import { paths } from './icons.js';
import { imageFile, loadImage } from './store.js';

export const $ = (selector, parent = document) => parent.querySelector(selector);
export const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
export function btn(action, symbol, label, cls = '', key = '', hint = '') {
  const title = hint || label;
  return `<button type="button" class="${cls}" data-action="${action}" data-key="${esc(key)}"
    title="${esc(title)}" aria-label="${esc(title)}">${symbol ? icon(symbol) : ''}${esc(label)}</button>`;
}
export const ib = (action, symbol, hint, key = '', cls = '') =>
  btn(action, symbol, '', 'icon ' + cls, key, hint);
export const input = (name, label, value = '', attrs = '') =>
  `<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
export const area = (name, label, value, placeholder = '', rows = 4) =>
  `<label>${esc(label)}<textarea name="${name}" rows="${rows}" placeholder="${esc(placeholder)}">
${esc(value)}</textarea></label>`;
export const options = (pairs, selected) => pairs.map(([key, text]) =>
  `<option value="${esc(key)}" ${key === selected ? 'selected' : ''}>${esc(text)}</option>`).join('');
export const select = (name, label, pairs, selected) =>
  `<label>${esc(label)}<select name="${name}">${options(pairs, selected)}</select></label>`;
export const empty = (symbol, title, action = '') =>
  `<div class="empty">${icon(symbol, 32)}<p>${esc(title)}</p>${action}</div>`;

const urls = new Map();
let pruneFrame;
function pruneDetachedImages() {
  pruneFrame=0;
  const live = new Set(Array.from(document.images,img=>img.src));
  for (const [blob,url] of urls) {
    if (live.has(url)) continue;
    URL.revokeObjectURL(url);
    urls.delete(blob);
  }
}
function schedulePrune() {
  if (!pruneFrame) pruneFrame=requestAnimationFrame(pruneDetachedImages);
}
export function media(blob) {
  if (!urls.has(blob)) {
    urls.set(blob, URL.createObjectURL(blob));
    schedulePrune();
  }
  return urls.get(blob);
}
export function releaseMedia() {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}
export function avatar(item) {
  return item.image
    ? `<img class="avatar" decoding="async" src="${media(item.image)}" alt="">`
    : `<span class="avatar tone${item.name.codePointAt(0) % 5}">${esc([...item.name][0])}</span>`;
}

export function artStrip(w,kind,id) {
  const items=w.artwork?.filter(e=>e.kind===kind && e.recordId===id && e.shown);
  if (!items?.length) return '';
  return `<div class="artStrip">${items.map(e=>`<button type="button" data-action="artGallery" data-key="${esc(e.id)}" title="${esc(e.label)}">
    <img loading="lazy" src="${media(e.image)}" alt="${esc(e.label)}"></button>`).join('')}</div>`;
}

let timer;
export function toast(message) {
  const box = $('#dialog').open ? $('#formError') : $('#toast');
  box.textContent = message;
  box.hidden = false;
  if (box.id === 'toast') {
    clearTimeout(timer);
    timer = setTimeout(() => box.hidden = true, 3200);
  }
}
export function report(error) {
  console.error(error);
  toast(error.message || '작업을 완료할 수 없습니다.');
}

const dialog = $('#dialog');
let dirty = false;
let drawing = false;
export function markDirty(value = true) {
  dirty = value;
  if (dirty) $('form',dialog)?.onDraft?.();
  window.chrome?.webview?.postMessage(dirty || drawing ? 'editing' : 'idle');
}
export function markDrawing(value = true) {
  drawing = value;
  markDirty(dirty);
}
export function closeDialog(force = false) {
  if (!dialog.open) return true;
  if (!force && (dialog.hasAttribute('data-saving') || (dirty && !confirm('저장하지 않은 변경 사항을 버릴까요?')))) return false;
  $('form',dialog)?.onDispose?.(force);
  markDirty(false);
  dialog.close();
  dialog.replaceChildren();
  schedulePrune();
  return true;
}
dialog.addEventListener('cancel', e => {
  e.preventDefault();
  closeDialog();
});
dialog.addEventListener('input', e => {
  if (!dialog.matches('.archiveDialog,.printDialog,.aiPanel') && !e.target.closest('.referenceDesk') && !e.target.matches('input[type=search],[data-index-picker],#writeField,#templateChoice') && $('button[type="submit"]',dialog)) markDirty();
});
dialog.addEventListener('keydown', e=>{
  if (!e.isComposing && e.ctrlKey && e.key.toLowerCase()==='s') {
    e.preventDefault();
    const save = $('button[type=submit]',dialog);
    if (save && !save.disabled && !dialog.matches('.smallModal,.aiPanel')) save.form.requestSubmit(save);
  }
});

export function modal(title, body, handler, ok = '저장', cls = '') {
  if (dialog.open && !closeDialog()) return;
  dialog.className = cls;
  dialog.innerHTML = `<form>
    <div class="modalHead"><h2>${esc(title)}</h2>${ib('dismiss','X','닫기')}</div>
    <div class="modalBody">${body}</div>
    <div id="formError" role="alert" hidden></div>
    ${handler ? `<footer>${btn('dismiss','','취소','outline')}
      <button type="submit" class="primary">${esc(ok)}</button></footer>` : ''}</form>`;
  const form = $('form', dialog);
  form.onsubmit = async event => {
    event.preventDefault();
    if (!handler || dialog.hasAttribute('data-saving')) return;
    event.stopPropagation();
    const submit = $('button[type="submit"]', form);
    submit.disabled = true;
    form.inert = true;
    dialog.setAttribute('data-saving', '');
    try {
      const data = Object.fromEntries(new FormData(form));
      for (const key of Object.keys(data)) {
        if (typeof data[key] === 'string' && !(form.elements.namedItem(key) instanceof HTMLTextAreaElement))
          data[key] = data[key].trim();
      }
      if ('name' in data && !data.name) throw new Error('이름을 입력해 주세요.');
      await handler(data, form);
      closeDialog(true);
    } catch (error) {
      report(error);
    } finally {
      dialog.removeAttribute('data-saving');
      form.inert = false;
      submit.disabled = false;
    }
  };
  $('.modalHead h2',form).id = 'dialogTitle';
  dialog.setAttribute('aria-labelledby','dialogTitle');
  dialog.showModal();
  const focus = $('[autofocus]', form);
  if (focus) focus.focus();
  return form;
}

const accept = 'image/jpeg,image/png,image/webp,image/gif,image/bmp';
export function pictureField(key, label, multiple = false) {
  return `<div class="pictures" data-slot="${key}"><div class="row between"><b>${label}</b>
    <label class="filePick">${icon('ImagePlus',16)} <span>이미지 선택</span><input type="file" accept="${accept}" ${multiple ? 'multiple' : ''}></label>
    </div><div class="thumbs"></div></div>`;
}

export function pictures(form, key, initial = []) {
  const host = $(`[data-slot="${key}"]`, form);
  const files = initial.filter(Boolean);
  const picker = $('input', host);
  let pending = Promise.resolve();
  function draw() {
    $('.filePick span',host).textContent = files.length ? (picker.multiple?'이미지 추가':'이미지 교체') : '이미지 선택';
    $('.thumbs', host).innerHTML = files.map((file, i) =>
      `<div class="thumb"><img src="${media(file)}" alt="첨부 이미지 ${i+1}"><button type="button" class="icon" data-index="${i}" title="첨부 해제" aria-label="이미지 ${i+1} 첨부 해제">${icon('X',14)}</button></div>`).join('');
  }
  host.onclick = e => {
    const remove = e.target.closest('[data-index]');
    if (remove) {
      files.splice(Number(remove.dataset.index), 1);
      markDirty();
      draw();
    }
  };
  picker.onchange = () => {
    const selection = [...picker.files];
    picker.value = '';
    if (!selection.length) return;
    pending = pending.then(async () => {
      const items = [];
      for (const file of selection) items.push(await imageFile(file));
      if (!host.isConnected) return;
      if (!picker.multiple) files.length = 0;
      files.push(...items);
      draw();
      markDirty();
    }).catch(report);
  };
  draw();
  return async () => {
    await pending;
    return files;
  };
}

export async function thumbnail(blob) {
  const image = await loadImage(blob);
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 360;
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  const w = image.width * scale, h = image.height * scale;
  canvas.getContext('2d').drawImage(image, (canvas.width-w)/2, (canvas.height-h)/2, w, h);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .86));
}
