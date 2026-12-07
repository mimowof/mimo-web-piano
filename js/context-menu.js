// 网页右键菜单：替掉系统菜单，按钮和快捷键能做的事这里都能点。

let root = null;
let list = null;
function ensureRoot() {
  if (root) return root;

  root = document.createElement('div');
  root.className = 'ctx-menu';
  root.hidden = true;
  root.setAttribute('role', 'menu');

  list = document.createElement('div');
  list.className = 'ctx-list';
  root.appendChild(list);

  document.body.appendChild(root);

  // 点空白 / 滚动 / Esc 都关掉
  root.addEventListener('pointerdown', (event) => event.stopPropagation());
  document.addEventListener('pointerdown', () => close(), true);
  window.addEventListener('resize', () => close());
  window.addEventListener('scroll', () => close(), true);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  return root;
}

export function close() {
  if (!root) return;
  root.hidden = true;
  list.replaceChildren();
}

/**
 * @param {number} x 视口坐标
 * @param {number} y
 * @param {Array<{label?:string, action?:Function, disabled?:boolean, separator?:boolean, hint?:string}>} items
 */
export function open(x, y, items) {
  ensureRoot();

  list.replaceChildren();

  for (const item of items) {
    if (!item) continue;

    if (item.separator) {
      const line = document.createElement('div');
      line.className = 'ctx-sep';
      list.appendChild(line);
      continue;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ctx-item';
    button.disabled = Boolean(item.disabled);

    const label = document.createElement('span');
    label.className = 'ctx-label';
    label.textContent = item.label || '';

    button.appendChild(label);

    if (item.hint) {
      const hint = document.createElement('span');
      hint.className = 'ctx-hint';
      hint.textContent = item.hint;
      button.appendChild(hint);
    }

    button.addEventListener('click', () => {
      const action = item.action;
      close();
      action?.();
    });

    list.appendChild(button);
  }

  // 先显示再量尺寸，才能贴着边缘收回来
  root.hidden = false;
  root.style.left = '0px';
  root.style.top = '0px';

  const rect = root.getBoundingClientRect();
  const maxX = window.innerWidth - rect.width - 8;
  const maxY = window.innerHeight - rect.height - 8;

  root.style.left = `${Math.max(8, Math.min(x, maxX))}px`;
  root.style.top = `${Math.max(8, Math.min(y, maxY))}px`;

}

export function isOpen() {
  return Boolean(root && !root.hidden);
}
