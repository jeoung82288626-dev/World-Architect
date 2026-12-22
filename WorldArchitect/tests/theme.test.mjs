import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTheme, themes } from '../Web/theme.js';

function render(config) {
  const vars = {};
  const dataset = {};
  applyTheme(config, {dataset,style:{setProperty:(name,value)=>{vars[name]=value;}}});
  return {...dataset,...vars};
}

test('all themes support independent typography and retain their default typeface',()=>{
  for (const theme of Object.keys(themes)) {
    const view = render({theme});
    assert.equal(view['--size'],'15px');
    assert.equal(view['--font'],theme==='book'?'var(--serif)':'var(--sans)');
    assert.equal(render({theme,font:'serif',size:'17'})['--font'],'var(--serif)');
    assert.equal(render({theme,font:'pretendard'})['--font'],'var(--sans)');
    assert.equal(render({theme,font:'auto',size:'14'})['--size'],'14px');
  }
});

test('legacy hidden defaults do not override presets, explicit custom settings survive',()=>{
  const previous = {font:'sans',size:'14'};
  assert.deepEqual(render({...previous,theme:'book'}),render({theme:'book'}));
  assert.equal(render({...previous,theme:'custom'})['--size'],'14px');
  const custom = render({theme:'custom',font:'serif',size:17,base:'#fffafa',accent:'#184274'});
  assert.equal(custom['--size'],'17px');
  assert.equal(custom['--font'],'var(--serif)');
  assert.equal(custom['--base'],'#fffafa');
  assert.equal(custom.light,'1');
  assert.equal(custom['--on'],'#ffffff');
});

test('unrecognized backup theme values fall back to usable settings',()=>{
  assert.deepEqual(render({theme:'constructor',font:'other',size:'100vw'}),render({}));
  assert.deepEqual(render({theme:'custom',base:['#ffffff'],accent:'invalid'}),render({theme:'custom'}));
});
