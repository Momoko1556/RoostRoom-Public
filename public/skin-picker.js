// Local customization controls; only a bundled skin ID is submitted.
const choices = Object.freeze([
  ['classic', '春日客厅（默认）', '暖木、花窗与春日花园'],
  ['modern', '现代轻奢', '柔和中性色与现代线条'],
  ['vintage', '欧式复古奢华', '复古深色、金边与古典纹样'],
]);
export const normalizeSkin = (skin) => choices.some(([id]) => id === skin) ? skin : 'classic';

export function mountSkinPicker(form) {
  const element = (tag, css, content) => {
    const el = form.ownerDocument.createElement(tag);
    if (css) el.className = css;
    if (content) el.textContent = content;
    return el;
  };
  const panel = element('fieldset', 'room-skin-picker');
  panel.append(element('legend', '', '房间风格'));
  const options = element('div', 'room-skin-options');
  const inputs = new Map();
  for (const [id, title, description] of choices) {
    const label = element('label', 'room-skin-option');
    const control = element('input');
    control.type = 'radio';
    control.name = 'skin';
    control.value = id;
    control.checked = id === 'classic';
    const info = element('span', 'room-skin-info');
    const sample = element('span', 'room-skin-sample');
    sample.dataset.swatch = id;
    sample.setAttribute('aria-hidden', 'true');
    info.append(element('b', '', title), element('small', '', description));
    label.append(control, sample, info);
    options.append(label);
    inputs.set(id, control);
  }
  panel.append(options, element('p', 'room-skin-note', '保存后切换外观；光景、房间设置和互动保留。'));
  form.elements.theme.closest('label').before(panel);
  return {
    set(skin) { inputs.get(normalizeSkin(skin)).checked = true; },
    get() { return normalizeSkin(new FormData(form).get('skin')); },
  };
}
