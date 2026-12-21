import test from 'node:test';
import assert from 'node:assert/strict';
import { targetPath, covered, authorizeTarget } from './target.js';

test('prefill exact directory, including an ungranted one', () => {
  const p = '/vol2/demo/配置';
  assert.equal(targetPath(p), p);
  for (const hint of [
    '配置',
    '/vol2/',
    '/vol2/@store',
    '/vol2/demo/../dir',
    '/vol2/demo//dir',
    '/etc',
    '/vol2/demo\n',
    42,
    null,
  ])
    assert.equal(targetPath(hint), '');
  assert.equal(covered(['/vol2/demo'], p), true);
  assert.equal(covered(['/vol2/demo'], '/vol2/demo2'), false);
});
test('one explicit grant for exact directory, never broaden to parent', async () => {
  const path = '/vol2/demo/docs';
  let roots = ['/vol1/example'],
    calls = 0;
  const grant = async (dir) => {
    assert.equal(dir, path);
    calls++;
    roots = [dir];
    return { code: 0, data: true };
  };
  assert.deepEqual(await authorizeTarget(path, grant, async () => roots), [
    path,
  ]);
  await authorizeTarget(path + '/nested', grant, async () => roots);
  assert.equal(calls, 1);
  await assert.rejects(
    authorizeTarget(
      path,
      async () => undefined,
      async () => [],
    ),
  );
  await assert.rejects(
    authorizeTarget(
      path,
      async () => ({ code: 0, data: [path] }),
      async () => ['/vol2/demo/docs2'],
    ),
  );
});

import { readWithGrant } from './target.js';
test('reauthorize the selected file only and retry once', async () => {
  const file = '/vol2/demo/values.yaml';
  const denied = Object.assign(Error('denied'), { code: 'FILE_ACCESS' });
  let reads = 0,
    grants = 0;
  const read = async (p) => {
    assert.equal(p, file);
    if (++reads === 1) throw denied;
    return 'content';
  };
  const grant = async (p) => {
    assert.equal(p, file);
    grants++;
    return { code: 0, data: [p] };
  };
  assert.equal(await readWithGrant(file, read, grant), 'content');
  assert.equal(reads, 2);
  assert.equal(grants, 1);
  await assert.rejects(
    readWithGrant(
      file,
      async () => {
        throw Error('UTF-8');
      },
      grant,
    ),
    /UTF-8/,
  );
  assert.equal(grants, 1);
  await assert.rejects(
    readWithGrant(
      file,
      async () => {
        throw denied;
      },
      async () => ({ code: 0, data: false }),
    ),
    /未获得/,
  );
  await assert.rejects(
    readWithGrant(
      file,
      async () => {
        throw denied;
      },
      grant,
    ),
    /仍无法/,
  );
  assert.equal(grants, 2);
});
