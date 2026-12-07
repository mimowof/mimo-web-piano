// 保存文件：三种落地方式，按浏览器能力自动降级。
//   download —— 走浏览器下载（手机上进「下载」目录，网页改不了这个位置）
//   share    —— 调用系统分享面板，可以自己选存到哪个 App / 文件夹（手机友好）
//   folder   —— File System Access API，直接写进用户选过的文件夹（桌面 Chrome / Edge）
// 文件夹句柄存在 IndexedDB 里，下次打开还能接着用。

const DB_NAME = 'web-piano-fs';
const DB_VERSION = 1;
const STORE = 'handles';
const DIR_KEY = 'save-dir';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export class FileSaver {
  constructor(mode = 'download') {
    this.mode = mode;
    this.dirHandle = null;
    this.dirName = '';
  }

  get folderSupported() {
    return typeof window.showDirectoryPicker === 'function' && typeof window.isSecureContext === 'boolean' && window.isSecureContext;
  }

  get shareSupported() {
    return typeof navigator.canShare === 'function' && typeof navigator.share === 'function';
  }

  async restore() {
    if (!this.folderSupported) return;
    try {
      const handle = await idbGet(DIR_KEY);
      if (handle) {
        this.dirHandle = handle;
        this.dirName = handle.name || '';
      }
    } catch {
      // IndexedDB 不可用就算了
    }
  }

  /** 让用户挑一个文件夹并记住它。 */
  async pickFolder() {
    if (!this.folderSupported) {
      throw new Error('这个浏览器不支持指定文件夹，换 Chrome / Edge 桌面版试试');
    }

    const handle = await window.showDirectoryPicker({ id: 'web-piano-save', mode: 'readwrite' });
    this.dirHandle = handle;
    this.dirName = handle.name || '';
    await idbSet(DIR_KEY, handle);
    return this.dirName;
  }

  async #ensurePermission() {
    if (!this.dirHandle) return false;
    const options = { mode: 'readwrite' };
    if ((await this.dirHandle.queryPermission?.(options)) === 'granted') return true;
    return (await this.dirHandle.requestPermission?.(options)) === 'granted';
  }

  describe() {
    if (this.mode === 'folder') {
      return this.dirName ? `文件夹：${this.dirName}` : '还没选文件夹（点右边按钮选一个）';
    }
    if (this.mode === 'share') return '保存时弹出系统分享面板，可自己选位置';
    return '保存到浏览器默认下载目录';
  }

  /**
   * 保存一个文件。
   * @returns {Promise<{where:'folder'|'share'|'download', note?:string}>}
   */
  async save(blob, fileName) {
    if (this.mode === 'folder' && this.dirHandle) {
      try {
        if (await this.#ensurePermission()) {
          const fileHandle = await this.dirHandle.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          return { where: 'folder', note: `已写入「${this.dirName}/` };
        }
        downloadBlob(blob, fileName);
        return { where: 'download', note: '文件夹权限没给，已改为下载' };
      } catch (error) {
        downloadBlob(blob, fileName);
        return { where: 'download', note: `写入文件夹失败（${error.message || error}），已改为下载` };
      }
    }

    if (this.mode === 'share') {
      try {
        const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: fileName });
          return { where: 'share' };
        }
      } catch {
        // 用户取消分享也会走到这里，直接落到下载
      }
    }

    downloadBlob(blob, fileName);
    return { where: 'download' };
  }
}
