import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const init = jest.fn<(options: { beforeSend: (event: Record<string, unknown>) => Record<string, unknown> }) => void>();
const captureException = jest.fn<(error: unknown, context: unknown) => void>();
const captureMessage = jest.fn<(message: string, context: unknown) => void>();
const integration = () => ({});

jest.unstable_mockModule('@sentry/node', () => ({
  init,
  captureException,
  captureMessage,
  flush: () => Promise.resolve(true),
  eventFiltersIntegration: integration,
  linkedErrorsIntegration: integration,
  dedupeIntegration: integration,
  contextLinesIntegration: integration,
  nodeContextIntegration: integration,
  onUncaughtExceptionIntegration: integration,
}));

const { flushErrorReports, initLogger, resetLogger } = await import('../../src/utils/logger.js');

describe('error reporting', () => {
  beforeEach(() => {
    resetLogger();
    jest.clearAllMocks();
  });

  afterEach(() => {
    delete process.env.SENTRY_DSN;
    resetLogger();
  });

  const logger = () => initLogger({ name: 'demo-mcp', console: false, fileMain: false });

  it('stays off without SENTRY_DSN', async () => {
    logger().error('boom', 'Test');
    await flushErrorReports();
    expect(init).not.toHaveBeenCalled();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('sends an Error as an exception, a message otherwise, and nothing below ERROR', async () => {
    process.env.SENTRY_DSN = 'http://key@127.0.0.1:9/1';
    const log = logger();
    const error = new Error('broke');
    log.warn('only a warning', 'Test');
    log.error('failed', 'Test', { error, secretThing: 'not sent' });
    log.error('plain failure', 'Test', { path: '/x' });
    await flushErrorReports();
    expect(captureException.mock.calls).toEqual([
      [error, { tags: { component: 'Test' }, extra: { message: 'failed' } }],
    ]);
    expect(captureMessage.mock.calls).toEqual([
      ['plain failure', { tags: { component: 'Test' }, extra: { message: 'plain failure' }, level: 'error' }],
    ]);
  });

  it('starts at the first error when the DSN arrives after import, and reports a cause', async () => {
    const log = logger();
    log.error('before', 'Test');
    process.env.SENTRY_DSN = 'http://key@127.0.0.1:9/1';
    const cause = new Error('late');
    log.error('after', 'Test', undefined, cause);
    await flushErrorReports();
    expect(init).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0]).toBe(cause);
  });

  it('never fails the caller when the SDK cannot start', async () => {
    process.env.SENTRY_DSN = 'not-a-dsn';
    init.mockImplementation(() => {
      throw new Error('bad dsn');
    });
    expect(() => logger().error('boom', 'Test')).not.toThrow();
    await expect(flushErrorReports()).resolves.toBeUndefined();
    expect(captureMessage).not.toHaveBeenCalled();
    init.mockReset();
  });

  it('masks the credential after a Bearer word', async () => {
    process.env.SENTRY_DSN = 'http://key@127.0.0.1:9/1';
    logger().error('start', 'Test');
    await flushErrorReports();
    const { beforeSend } = init.mock.calls[0][0];
    const scrubbed = (message: string) => beforeSend({ message }).message;
    expect(scrubbed('token: Bearer abc')).toBe('token: Bearer [REDACTED]');
    expect(scrubbed('sent Bearer abc')).toBe('sent Bearer [REDACTED]');
    expect(scrubbed('token: Bearer abc123DEF')).toBe('token: Bearer [TOKEN]');
  });

  it('scrubs secrets and PII from events and tags them with the server name', async () => {
    process.env.SENTRY_DSN = 'http://key@127.0.0.1:9/1';
    logger().error('start', 'Test');
    await flushErrorReports();
    const event = init.mock.calls[0][0].beforeSend({
      message: 'password: hunter2-long for a@b.com',
      exception: { values: [{ value: 'GET /x?api_key=abcdef failed' }] },
    });
    expect(event).toEqual({
      message: 'password: [REDACTED] for [EMAIL]',
      exception: { values: [{ value: 'GET /x?api_key=[REDACTED] failed' }] },
      tags: { server: 'demo-mcp' },
    });
  });
});
