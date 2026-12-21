// A hint is only a suggested location. Never infer a location from a leaf name.
export function targetPath(hint) {
  if (typeof hint !== 'string' || !/^\/vol\d+\/[^@/]/.test(hint)) return '';
  if (/[\x00-\x1F]/.test(hint) || new TextEncoder().encode(hint).length > 4095)
    return '';
  return hint
    .split('/')
    .slice(1)
    .every((part) => part && part !== '.' && part !== '..')
    ? hint
    : '';
}
export function covered(roots, dir) {
  return !!dir && roots.some((r) => dir === r || dir.startsWith(r + '/'));
}
export async function authorizeTarget(dir, authorize, readRoots) {
  if (!dir || targetPath(dir) !== dir) throw Error('请核对保存目录');
  const current = await readRoots();
  if (covered(current, dir)) return current;
  const result = await authorize(dir);
  if (!result || result.code !== 0 || result.data === false)
    throw Error('未授权此目录，未创建文件');
  // Older SDKs return a boolean, newer host versions return paths. Verify with the gateway.
  const allowed = await readRoots();
  if (!covered(allowed, dir)) throw Error('飞牛尚未授予该目录权限，请重试');
  return allowed;
}

// Limit the retry to one explicit grant of the exact file. Never escalate to its parent.
export async function readWithGrant(path, read, grant) {
  try {
    return await read(path);
  } catch (e) {
    if (
      e.code !== 'FILE_ACCESS' ||
      !targetPath(path) ||
      path.split('/').length < 4
    )
      throw e;
  }
  const result = await grant(path);
  if (
    !result ||
    result.code !== 0 ||
    !(
      result.data === true ||
      (Array.isArray(result.data) &&
        result.data.some((p) => p === path || '/' + p === path))
    )
  )
    throw Error('未获得该文件的授权，未打开文件');
  try {
    return await read(path);
  } catch (e) {
    if (e.code === 'FILE_ACCESS')
      throw Error('授权后仍无法读取，请检查飞牛账号的文件权限及文件是否存在');
    throw e;
  }
}
