// 保存文件：优先弹系统的「另存为」对话框，让用户自己选位置和文件名。
//
// 浏览器能弹出真正的另存为对话框的只有 File System Access API
// （Chrome / Edge 支持，且要求 https 或 localhost）。
// Firefox、Safari、iOS 都不支持，那就退回 <a download> —— 文件直接进下载目录。
//
// 有个坑必须注意：showSaveFilePicker 只能在用户手势里调用，
// 而且这个「手势」是有时效的（Chrome 大约 5 秒）。
// 所以「先渲染、渲染完再问存哪」是不行的 —— 渲染一久浏览器就不认手势了，
// 会抛 SecurityError。需要异步准备内容的场景（比如导出音频），
// 要先调用 pickSaveTarget 拿到落点，再去做耗时的工作。

/** 这个浏览器能不能弹出真正的「另存为」。 */
export function canSaveAs() {
  return (
    typeof window !== 'undefined' &&
    typeof window.showSaveFilePicker === 'function' &&
    window.isSecureContext !== false
  );
}

/**
 * 让用户挑一个保存位置。
 * 必须在用户点击的同步流程里调用（中间不能先 await 一个耗时的操作）。
 *
 * @returns {Promise<
 *   { kind: 'handle', handle: FileSystemFileHandle } |
 *   { kind: 'unsupported', error?: unknown } |
 *   { kind: 'cancelled' }
 * >}
 */
export async function pickSaveTarget({ fileName, description, accept } = {}) {
  if (!canSaveAs()) return { kind: 'unsupported' };

  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: fileName,
      // 用户可能想存成别的类型，别把「所有文件」选项去掉
      excludeAcceptAllOption: false,
      types: accept ? [{ description, accept }] : undefined,
    });
    return { kind: 'handle', handle };
  } catch (error) {
    // 用户点了取消：这不是错误，静默处理
    if (error?.name === 'AbortError') return { kind: 'cancelled' };
    // 其他情况（权限策略、类型不被接受等）：退回普通下载
    return { kind: 'unsupported', error };
  }
}

/** 把内容写进已经挑好的文件。 */
export async function writeToHandle(handle, blob) {
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
  } finally {
    await writable.close();
  }
}

/** 老办法：塞进 <a download> 点一下，文件进浏览器下载目录。 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/**
 * 把 blob 交到 target 指定的地方。
 * @param {{kind: string, handle?: FileSystemFileHandle}} target pickSaveTarget 的结果
 * @returns {Promise<'saved'|'downloaded'>}
 */
export async function deliver(target, blob, fileName) {
  if (target.kind === 'handle' && target.handle) {
    await writeToHandle(target.handle, blob);
    return 'saved';
  }
  downloadBlob(blob, fileName);
  return 'downloaded';
}

/** 存完给用户的一句话。 */
export function describeResult(result, fileName) {
  return result === 'saved'
    ? `已保存 ${fileName}`
    : `已保存 ${fileName}（该浏览器不支持另存为，文件在下载目录）`;
}
