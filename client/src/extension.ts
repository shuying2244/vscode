import * as path from 'path';
import { commands, ExtensionContext, window, workspace } from 'vscode';


import {
    LanguageClient,
} from 'vscode-languageclient/node';

import { get_client } from './client';
import { registerDebugAdapterDescriptorFactory } from './debugger';

let client: LanguageClient;
let restarting = false;

function isDisposedConnection(data: unknown): boolean {
    const message = data instanceof Error ? data.message : String(data ?? '');
    return message.includes('Connection got disposed');
}

async function restartServer(): Promise<void> {
    if (!client || restarting) {
        return;
    }
    restarting = true;
    const reportError = client.error.bind(client);
    // 停连接时，未完成的请求会被取消。这不是失败，不提示用户。
    client.error = (message, data, showNotification) => {
        if (isDisposedConnection(data)) {
            return;
        }
        reportError(message, data, showNotification);
    };
    try {
        if (client.needsStop()) {
            await client.stop();
        }
        client.start();
        await client.onReady();
        window.showInformationMessage('Erlang 语言服务已重启');
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        window.showErrorMessage('重启 Erlang 语言服务失败: ' + message);
    } finally {
        client.error = reportError;
        restarting = false;
    }
}

export async function activate(context: ExtensionContext) {

    context.subscriptions.push(registerDebugAdapterDescriptorFactory(context));
    context.subscriptions.push(commands.registerCommand('erlang_lsx.restartServer', restartServer));

    client = await get_client(context),
    client.start();
    context.subscriptions.push(workspace.onDidChangeConfiguration(event => {
        if (!event.affectsConfiguration('erlang_lsx.upperCaseId')) {
            return;
        }
        const upperCaseId = workspace.getConfiguration('erlang_lsx').get<boolean>('upperCaseId', true);
        // 启动完成前 sendNotification 会抛错，等语言服务就绪后再发
        client.onReady().then(() => {
            client.sendNotification('workspace/didChangeConfiguration', {
                settings: { upperCaseId }
            });
        }).then(undefined, () => undefined);
    }));
}

export function deactivate(): Thenable<void> | undefined {
    if (!client) {
        return undefined;
    }
    return client.stop();
}
