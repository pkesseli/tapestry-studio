import { expect, test } from 'vitest';
import { engineOptions } from './engine';

test('without a server address the app stays in practice mode', () => {
  expect(engineOptions({})).toEqual({});
});

test('with a server address shots go to the Mac, with its token and optional video model', () => {
  const options = engineOptions({
    TAPESTRY_MODEL_SERVER_URL: 'http://127.0.0.1:8765',
    TAPESTRY_MODEL_SERVER_TOKEN: 'secret-token-123456',
    TAPESTRY_VIDEO_MODEL: 'minimax-h3-r2v',
  });
  expect(options.providerId).toBe('mac');
  expect(options.model).toBe('minimax-h3-r2v');
  expect(options.registry?.get('mac')?.manifest.id).toBe('mac');
  expect(options.queue?.configFor?.('mac')).toEqual({
    url: 'http://127.0.0.1:8765',
    token: 'secret-token-123456',
  });
  expect(options.queue?.configFor?.('mock')).toEqual({});
});
