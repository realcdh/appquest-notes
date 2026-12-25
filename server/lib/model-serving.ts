// OpenAI-compatible client for Databricks Model Serving (token logic from the rag-chat template).
import { createOpenAI } from '@ai-sdk/openai';
import { Config } from '@databricks/sdk-experimental';

async function getDatabricksToken() {
  if (process.env.DATABRICKS_TOKEN) return process.env.DATABRICKS_TOKEN;
  const profile = process.env.DATABRICKS_CONFIG_PROFILE;
  const config = new Config(profile ? { profile } : {});
  await config.ensureResolved();
  const headers = new Headers();
  await config.authenticate(headers);
  const authHeader = headers.get('Authorization');
  if (!authHeader) throw new Error('Failed to get Databricks token. Check your CLI profile or set DATABRICKS_TOKEN.');
  return authHeader.replace('Bearer ', '');
}

export async function modelServing() {
  const host = (process.env.DATABRICKS_HOST ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  return createOpenAI({ baseURL: `https://${host}/serving-endpoints`, apiKey: await getDatabricksToken() });
}
