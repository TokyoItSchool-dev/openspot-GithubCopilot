#!/usr/bin/env node
// クイズ付きスライドの AWS 構成（スタック名・リソース名は -c name=<名前>。既定 training-quiz、ap-northeast-1）
//
//   ブラウザ ──https──▶ CloudFront ─┬─ /*      ─▶ S3（受講者配布版スライド＋講師用集計画面）
//                                   └─ /api/*  ─▶ API Gateway（HTTP API）─▶ Lambda ─▶ DynamoDB
//
// スライドと API が同じドメインなので、ブラウザの CORS 設定は不要。
// デプロイ（quiz/README.md 参照）：
//   npx cdk deploy -c name=<研修ごとの名前> -c adminKey=<講師キー> [-c basicAuth=<ユーザー>:<パスワード>]
// 同じ AWS アカウントのほかの環境とぶつからないよう、リソース名はすべて <name> で始める。
'use strict';
const path = require('path');
const fs = require('fs');
const cdk = require('aws-cdk-lib');
const dynamodb = require('aws-cdk-lib/aws-dynamodb');
const lambda = require('aws-cdk-lib/aws-lambda');
const logs = require('aws-cdk-lib/aws-logs');
const apigwv2 = require('aws-cdk-lib/aws-apigatewayv2');
const integrations = require('aws-cdk-lib/aws-apigatewayv2-integrations');
const s3 = require('aws-cdk-lib/aws-s3');
const s3deploy = require('aws-cdk-lib/aws-s3-deployment');
const cloudfront = require('aws-cdk-lib/aws-cloudfront');
const origins = require('aws-cdk-lib/aws-cloudfront-origins');

const ROOT = path.join(__dirname, '..', '..', '..'); // リポジトリのルート
const API_DIR = path.join(ROOT, 'quiz', 'api');
const WEB_DIR = path.join(ROOT, 'slides', 'dist', 'web'); // make_dist.py が作る（受講者版スライド＋quiz-admin）

class QuizStack extends cdk.Stack {
  constructor(scope, id, props) {
    super(scope, id, props);
    const N = props.name;
    const adminKey = this.node.tryGetContext('adminKey');
    const basicAuth = this.node.tryGetContext('basicAuth'); // 任意。"user:pass"
    if (!adminKey || String(adminKey).length < 12) throw new Error('-c adminKey=<12文字以上の講師キー> を指定してください');
    if (!fs.existsSync(path.join(WEB_DIR, 'index.html'))) throw new Error('slides/dist/web がありません。先に python -X utf8 slides/tools/make_dist.py を実行してください');

    // 回答（pk = "<cohort>#<quizId>", sk = ニックネーム）。ttl で30日後に自動削除
    const table = new dynamodb.Table(this, 'Answers', {
      tableName: `${N}-answers`,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const fn = new lambda.Function(this, 'ApiFn', {
      functionName: `${N}-api`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'lambda.handler',
      code: lambda.Code.fromAsset(API_DIR, { exclude: ['local-server.mjs'] }),
      memorySize: 256,
      timeout: cdk.Duration.seconds(10),
      environment: { TABLE_NAME: table.tableName, ADMIN_KEY: String(adminKey), TTL_DAYS: '30' },
      logGroup: new logs.LogGroup(this, 'ApiLogs', {
        logGroupName: `/aws/lambda/${N}-api`,
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(fn);

    const api = new apigwv2.HttpApi(this, 'Api', { apiName: N });
    api.addRoutes({
      path: '/api/{proxy+}',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration('ApiInt', fn),
    });
    // 受講者数十人の研修向けの上限（いたずら・誤操作の連打対策）
    api.defaultStage.node.defaultChild.defaultRouteSettings = { throttlingRateLimit: 20, throttlingBurstLimit: 50 };

    const bucket = new s3.Bucket(this, 'Web', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ビューアーリクエスト：任意のベーシック認証＋「/day1/」→「/day1/index.html」の書き換え
    const authLine = basicAuth ? `'Basic ${Buffer.from(String(basicAuth)).toString('base64')}'` : 'null';
    const viewerFn = new cloudfront.Function(this, 'ViewerFn', {
      functionName: `${N}-viewer`,
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var req = event.request, expected = ${authLine};
  if (expected) {
    var h = req.headers.authorization;
    if (!h || h.value !== expected) {
      return { statusCode: 401, statusDescription: 'Unauthorized',
        headers: { 'www-authenticate': { value: 'Basic realm="training"' } } };
    }
  }
  if (!req.uri.startsWith('/api/') && req.uri.endsWith('/')) req.uri += 'index.html';
  return req;
}`),
    });
    const fa = [{ function: viewerFn, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }];

    const dist = new cloudfront.Distribution(this, 'Cdn', {
      comment: `${N} slides`,
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: fa,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new origins.HttpOrigin(`${api.apiId}.execute-api.${this.region}.amazonaws.com`),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: fa,
        },
      },
    });

    new s3deploy.BucketDeployment(this, 'DeployWeb', {
      destinationBucket: bucket,
      sources: [s3deploy.Source.asset(WEB_DIR)],
      distribution: dist,
      distributionPaths: ['/*'],
    });

    new cdk.CfnOutput(this, 'SlidesUrl', { value: `https://${dist.distributionDomainName}/` });
    new cdk.CfnOutput(this, 'AdminUrl', { value: `https://${dist.distributionDomainName}/quiz-admin/` });
  }
}

const app = new cdk.App();
const name = app.node.tryGetContext('name') || 'training-quiz';
if (!/^[a-z][a-z0-9-]{2,40}$/.test(name)) throw new Error('-c name は英小文字・数字・ハイフン（3〜41文字、先頭は英字）');
new QuizStack(app, name, {
  name,
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' },
  description: `Training slides with quiz: ${name} (S3+CloudFront+HTTP API+Lambda+DynamoDB)`,
  tags: { project: name, component: 'quiz' },
});
