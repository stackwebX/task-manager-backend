import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { handler as mutate } from './mutation';
const lambda = new LambdaClient({});
export async function handler(event: Parameters<typeof mutate>[0]) {
  const result = await mutate(event);
  if (result) {
    const deleted = event.operation === 'deleteTask';
    const change = { action: event.operation, id: deleted ? event.id : result.id, task: deleted ? null : result };
    try {
      await lambda.send(new InvokeCommand({
        FunctionName: process.env.SUBSCRIPTION_FUNCTION!, InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify({operation:'publish', change}))
      }));
    } catch (error) {
      // The DB transaction has already committed. Do not report a false write failure.
      console.error('SUBSCRIPTION_PUBLISH_FAILED', error);
    }
  }
  return result;
}
