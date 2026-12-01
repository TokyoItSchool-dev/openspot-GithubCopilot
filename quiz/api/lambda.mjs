// AWS Lambda の入口（API Gateway HTTP API ペイロード v2）。保存先は DynamoDB。
// 環境変数：TABLE_NAME（必須）、ADMIN_KEY（講師用集計のキー）、TTL_DAYS（回答の保存日数。既定 30）
// AWS SDK v3 は Lambda の Node.js ランタイムに同梱されているので、追加のパッケージは不要。
import { readFileSync } from 'node:fs';
import { DynamoDBClient, ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { createApp } from './core.mjs';

const quizzes = JSON.parse(readFileSync(new URL('./quizzes.json', import.meta.url), 'utf8'));
const TABLE = process.env.TABLE_NAME;
const TTL_DAYS = Number(process.env.TTL_DAYS || 30);
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// テーブル：pk = "<cohort>#<quizId>"、sk = ニックネーム
const store = {
  async putFirst(cohort, quizId, nickname, rec) {
    const pk = `${cohort}#${quizId}`;
    const item = { pk, sk: nickname, nickname, ...rec, ttl: Math.floor(Date.now() / 1000) + TTL_DAYS * 86400 };
    try {
      await db.send(new PutCommand({ TableName: TABLE, Item: item, ConditionExpression: 'attribute_not_exists(pk)' }));
      return { created: true, record: item };
    } catch (e) {
      if (!(e instanceof ConditionalCheckFailedException) && e.name !== 'ConditionalCheckFailedException') throw e;
      const got = await db.send(new GetCommand({ TableName: TABLE, Key: { pk, sk: nickname } }));
      return { created: false, record: got.Item };
    }
  },
  async list(cohort, quizId) {
    const items = [];
    let ExclusiveStartKey;
    do {
      const r = await db.send(new QueryCommand({
        TableName: TABLE, KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': `${cohort}#${quizId}` }, ExclusiveStartKey,
      }));
      items.push(...(r.Items || []));
      ExclusiveStartKey = r.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  },
};

const app = createApp({ store, quizzes, adminKey: process.env.ADMIN_KEY });

export async function handler(event) {
  let body = null;
  if (event.body) {
    try {
      body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body);
    } catch {
      return { statusCode: 400, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: 'JSON が不正です' }) };
    }
  }
  const r = await app(event.requestContext.http.method, event.rawPath, event.queryStringParameters || {}, body, event.headers || {});
  return {
    statusCode: r.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(r.body),
  };
}
