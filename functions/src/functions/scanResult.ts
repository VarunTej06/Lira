import { app, type InvocationContext } from '@azure/functions';
import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { type ScanConfig, loadConfig } from '../config';
import { handleScanEvent, type Log } from '../handle';
import { eventFromQueueMessage } from '../queueMessage';

let loaded: { config: ScanConfig; credential: DefaultAzureCredential; blobs: BlobServiceClient } | undefined;

function runtime() {
  if (!loaded) {
    const config = loadConfig(process.env);
    const credential = new DefaultAzureCredential();
    loaded = { config, credential, blobs: new BlobServiceClient(config.accountUrl, credential) };
  }
  return loaded;
}

const logOf = (context: InvocationContext): Log => ({
  info: (message, fields) => context.log(message, fields ?? {}),
  warn: (message, fields) => context.warn(message, fields ?? {}),
  error: (message, fields) => context.error(message, fields ?? {}),
});

export async function scanResult(message: unknown, context: InvocationContext): Promise<void> {
  const log = logOf(context);
  const event = eventFromQueueMessage(message);
  if (event === undefined) {
    log.warn('queue message ignored', { reason: 'malformed' }); // never the content; retrying cannot fix it
    return;
  }
  let rt: ReturnType<typeof runtime>;
  try {
    rt = runtime();
  } catch (error) {
    log.error('function settings are missing or invalid', { problem: error instanceof Error ? error.message : 'unknown' });
    throw error;
  }
  await handleScanEvent(event, rt.config, {
    openBlob: (container, path) => rt.blobs.getContainerClient(container).getBlobClient(path),
    getToken: async scope => (await rt.credential.getToken(scope)).token,
    fetch,
  }, log);
}

app.storageQueue('scanResult', { queueName: 'scan-results', connection: 'ScanQueue', handler: scanResult });
