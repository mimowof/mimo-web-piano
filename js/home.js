// 首页（/）入口：只装共享的图标和顶栏，真正的功能都在 /piano/ 和 /arrange/。

import { mountShell, isPortraitPhone } from './shell.js';

mountShell({ route: 'home' });

// 竖屏手机上，首页卡片已经够用；横过来时键盘式的入口更顺手，
// 这里只在真正的手持竖屏设备上给一句提示，电脑端完全不参与。
if (isPortraitPhone()) {
  document.body.dataset.layout = 'portrait';
}
