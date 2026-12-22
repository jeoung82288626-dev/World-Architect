export const themes = {
  classic:['클래식 다크','#101923','#e8c58b'],
  dark:['모던 다크','#181a20','#94bcff'],
  light:['모던 라이트','#e9eff6','#275da8'],
  book:['고서','#eadabb','#814825'],
  custom:['사용자 지정','#172522','#cbe1ac']
};
export const typefaces = [['auto','테마 기본'],['pretendard','프리텐다드'],['serif','명조체']];
export const sizes = ['14','15','16','17'];
const hexColor = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export function appearance(config = {}) {
  const theme = typeof config.theme === 'string' && Object.hasOwn(themes,config.theme) ? config.theme : 'classic';
  // Older presets saved the hidden defaults even though they were unused.
  const legacy = theme !== 'custom' && config.font === 'sans';
  return {
    theme,
    font:typefaces.some(([id])=>id===config.font) ? config.font : 'auto',
    size:!legacy && sizes.includes(String(config.size)) ? String(config.size) : '15',
    base:hexColor(config.base,themes.custom[1]),
    accent:hexColor(config.accent,themes.custom[2])
  };
}

function luminance(hex) {
  const [r,g,b] = hex.slice(1).match(/../g).map(x=>{
    const v=parseInt(x,16)/255;
    return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b;
}

export function contrast(a,b) {
  const x=luminance(a), y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}

function towards(color,white,amount) {
  const channels=color.slice(1).match(/../g).map(x=>parseInt(x,16));
  return '#'+channels.map(c=>Math.round(c*(1-amount)+(white?255:0)*amount).toString(16).padStart(2,'0')).join('');
}

// Only adjust the rendered palette. Original color choices remain editable.
function palette(base,tint) {
  const light=luminance(base)>.18;
  const readable=light?'#526275':'#afbdcd';
  let bg=base;
  for (let i=1;i<=20 && contrast(bg,readable)<4.8;i++) bg=towards(base,light,i/20);
  let accent=tint;
  for (let i=1;i<=20 && contrast(bg,accent)<5.4;i++) accent=towards(tint,!light,i/20);
  return [bg,accent,light];
}

export function applyTheme(config = {}, root = document.documentElement) {
  const {theme,font,size,base,accent} = appearance(config);
  const [bg,tint,light] = theme==='custom' ? palette(base,accent) :
    [themes[theme][1],themes[theme][2],luminance(themes[theme][1])>.18];
  root.dataset.theme = theme;
  root.dataset.light = light ? '1' : '0';
  root.style.setProperty('--size',size+'px');
  root.style.setProperty('--font',font==='serif' || (font==='auto' && theme==='book') ? 'var(--serif)' : 'var(--sans)');
  root.style.setProperty('--base',bg);
  root.style.setProperty('--accent',tint);
  root.style.setProperty('--on',contrast(tint,'#ffffff')>=4.5 ? '#ffffff' : contrast(tint,'#162130')>=4.5 ? '#162130' : '#000000');
}
