import { newWorld } from './store.js';
import { snapshot } from './eras.js';

export async function example() {
  const map = await (await fetch('./assets/arcadia.png')).blob();
  const world = newWorld('아르카디아', map);
  world.sample = true;
  world.summary = '왕관이 사라진 밤, 왕국의 모든 시계가 열세 번 울렸다.';
  world.categories = [
    { id: 'kingdoms', name: '국가', pinned: true },
    { id: 'legends', name: '전설', pinned: true },
    { id: 'history', name: '역사' }
  ];
  function area(id, name, color, note, points) {
    world.regions.push({ id, name, color, note, shapes: [{ type: 'poly', points }] });
  }
  area('capital', '루멘 왕도', '#2a8294', '두 강이 만나는 곳에 세워진 왕국의 수도. 해마다 동지에 새 왕실 시계가 봉헌된다.',
    [[.31,.36],[.38,.30],[.49,.205],[.605,.21],[.666,.285],[.735,.35],[.706,.48],[.66,.537],[.498,.586],[.407,.575],[.337,.5]]);
  area('woods', '은빛 숲', '#31794d', '폭포 아래의 동굴에는 숲에서 길을 잃은 사람들의 이름이 새겨져 있다.',
    [[0,0],[.29,0],[.338,.067],[.417,.14],[.405,.217],[.316,.31],[.21,.34],[.152,.44],[0,.5]]);
  area('peaks', '서릿발 산맥', '#725dac', '북부의 오래된 봉화대와 폐광을 잇는 숨겨진 길이 있다.',
    [[.528,.135],[.633,0],[1,0],[1,.35],[.828,.322],[.748,.266],[.667,.25]]);
  area('port', '미르 항구', '#3e66ba', '수도에서 보낸 편지와 먼 바다의 소식이 만나는 자유 무역항.',
    [[.045,.678],[.086,.604],[.16,.538],[.26,.554],[.33,.65],[.362,.742],[.29,.836],[.162,.746],[.058,.77]]);
  area('fields', '노을 평원', '#ba711e', '왕국의 곡창 지대. 추수철에는 들판이 온통 금빛으로 물든다.',
    [[.48,.642],[.702,.554],[.88,.473],[1,.51],[1,.698],[.842,.795],[.709,.852],[.553,.794]]);
  world.places = [
    {id:'palace', name:'새벽궁', region:'capital', point:[.534,.321], note:'열세 번째 종소리가 처음 들린 곳.'},
    {id:'tower', name:'호수의 탑', region:'woods', point:[.123,.179], note:'왕국에서 유일하게 시계가 없는 탑.'},
    {id:'light', name:'남쪽 등대', region:'port', point:[.07,.653], note:'비밀 선단의 신호를 기다리는 등대.'}
  ];
  world.people = [
    {id:'kai',name:'카이 에른스트',role:'왕실 기사단장',region:'capital',point:[.468,.481],importance:5,
      note:'이름을 한 번 들은 사람의 목소리는 결코 잊지 않는다. 왕궁의 남문을 지키고 있다.',
      story:'왕관이 사라진 밤, 카이는 열세 번째 종소리 사이에서 죽은 형의 목소리를 들었다.',
      secret:'왕관의 문양이 찍힌 열쇠를 숨기고 있다.',
      fields:[['나이','27세'],['소속','왕실 기사단'],['퀘스트','사라진 왕관\n왕관의 파편을 찾아 새벽궁의 대장장이에게 가져간다.']],
      links:['ellia','palace','crown']},
    {id:'ellia',name:'엘리아',role:'왕실 기록관',region:'capital',point:[.632,.394],importance:4,
      note:'지워진 글자 위에 손을 대면 원래 문장을 읽을 수 있다.',
      fields:[['퀘스트','왕실 서고에서 사라진 족보를 복원한다.']],links:['kai','clock']},
    {id:'noa',name:'노아',role:'시계 수리공',region:'capital',point:[.396,.385],importance:3,
      note:'모든 시계가 멈춘 시각을 기록하고 있다.',links:['clock']},
    {id:'lea',name:'레아',role:'숲지기',region:'woods',point:[.27,.218],importance:4,note:'밤마다 호수 위에 떠오르는 별빛을 수집한다.'},
    {id:'leon',name:'레온',role:'선장',region:'port',point:[.217,.68],importance:3,note:'항구의 오래된 밀수로에 밝다.'},
    {id:'ian',name:'이안',role:'파수꾼',region:'peaks',point:[.824,.232],importance:2,note:'설산을 홀로 지키는 파수꾼.'}
  ];
  world.notes = [
    {id:'lumen',name:'루멘 왕국',category:'kingdoms',stage:'확정',note:'두 강 사이에 세워진 시계 장인들의 나라. 왕도와 미르 항구를 잇는 수로를 따라 성장했다.\n\n국왕은 즉위식에서 백성들이 가져온 금속으로 시계를 만든다. 그 시계가 멈추는 날 왕위도 다음 사람에게 넘어간다.',links:['capital','port','clock']},
    {id:'crown',name:'새벽의 왕관',category:'legends',stage:'작성 중',note:'첫 햇살을 담아 세공했다는 왕관. 안쪽에는 제국이 사라지기 전부터 존재한 언어로 한 문장이 새겨져 있다.\n\n“하루의 마지막 한 시간은 누구의 것도 아니다.”',links:['kai','palace']},
    {id:'clock',name:'열세 번째 종소리',year:'제국력 225년',category:'history',stage:'아이디어',note:'동짓날 밤, 멈췄던 시계들이 일제히 종을 울렸다. 이튿날 왕실 기록에서 딱 한 사람의 이름이 사라졌다.',links:['crown','noa']}
  ];
  world.relations = [
    {id:'oath',from:'kai',to:'ellia',name:'비밀 동맹',mutual:true,color:'#c79c55',note:'왕관이 사라진 밤의 기록을 함께 복원하고 있다.'},
    {id:'source',from:'leon',to:'lea',name:'정보 제공',mutual:false,color:'#579acd',note:'매달 그믐에 항구의 소식을 전한다.'},
    {id:'siblings',from:'lea',to:'ian',name:'남매',mutual:true,color:'#a686d0',note:'두 사람은 같은 숲에서 자랐다.'},
    {id:'watch',from:'ian',to:'kai',name:'경계',mutual:false,color:'#d06a60',note:'카이가 지닌 열쇠의 출처를 의심한다.'},
    {id:'clockwork',from:'ellia',to:'noa',name:'조사 의뢰',mutual:false,color:'#4fb7a2',note:'열세 번째 종소리가 울린 시계를 맡겼다.'}
  ];
  world.events = [
    {id:'founding',year:'제국력 102년',name:'루멘 왕국 건국',note:'두 강의 합류점에 첫 시계탑이 세워졌다. 초대 국왕은 시계의 태엽을 백성에게 맡겼다.',links:['capital','lumen']},
    {id:'departure',year:'제국력 226년 1월',name:'북부로 향한 수색대',note:'동이 트기 전, 왕실 기사단의 선발대가 얼어붙은 산길로 들어섰다.',links:['kai','peaks','ian']}
  ];
  world.quests = [
    {id:'fragments',name:'사라진 왕관',type:'메인',status:'진행 중',giver:'kai',location:'palace',
      condition:'열세 번째 종소리의 기록을 읽는다.',objective:'왕관의 파편을 찾아 새벽궁의 대장장이에게 가져간다.',
      reward:'왕실 서고의 열쇠',success:'봉인된 서고에 들어갈 수 있다.',failure:'다음 동지까지 궁의 출입이 금지된다.',next:['genealogy']},
    {id:'genealogy',name:'사라진 족보',type:'서브',status:'미시작',giver:'ellia',location:'capital',
      objective:'왕실 서고에서 사라진 족보를 복원한다.',reward:'옛 왕도의 지도',next:[]}
  ];
  world.templates = [
    {id:'knight',kind:'people',name:'왕실 기사단원',fields:[['나이',''],['소속','왕실 기사단'],['특기',''],['맹세','']]},
    {id:'landmark',kind:'places',name:'고대 유적',fields:[['발견 시기',''],['건축 양식',''],['남겨진 단서','']]},
    {id:'country',kind:'notes',name:'국가 설정',fields:[['수도',''],['통치 체제',''],['주요 산업',''],['외교 관계','']]}
  ];
  world.people[0].birth='제국력 198년';
  world.regions[0].owner='루멘 왕실';
  const winter = {...snapshot(world),id:'winter',name:'긴 겨울',year:'제국력 226년',note:'왕실이 자취를 감춘 뒤 기사단이 왕도를 지킨다. 카이는 파편의 행방을 쫓아 북부로 떠났다.'};
  Object.assign(winter.regions[0],{name:'루멘 성채',owner:'왕실 기사단',color:'#8557ae'});
  Object.assign(winter.people[0],{region:'peaks',point:[.75,.195]});
  winter.places[2].absent=true;
  world.eras.push(winter);
  world.events[1].era='winter';
  world.scenes=[
    {id:'midnight',type:'시작',name:'열세 번째 종',note:'광장의 시계가 자정을 넘겨 한 번 더 울렸다. 궁전 쪽에서 카이가 다급히 손짓한다. 골목 끝에는 파란 등불이 멀어지고 있다.',
      links:['clock','kai'],quest:'fragments',choices:[{label:'카이를 따른다',target:'archive'},{label:'등불을 쫓는다',target:'ferry'}]},
    {id:'archive',type:'장면',name:'닫힌 왕실 서고',note:'엘리아가 지워진 족보를 펼친다. 왕의 이름을 지운 자리에 카이의 이름이 남아 있다.',
      links:['ellia','palace'],quest:'genealogy',choices:[{label:'봉인을 푼다',condition:'왕실 서고의 열쇠 보유',target:'dawn'}]},
    {id:'ferry',type:'장면',name:'마지막 나룻배',note:'등불의 주인은 항구에서 사라진 선장 레온이다. 그의 손에서 왕관의 파편이 빛난다.',
      links:['leon','port'],choices:[{label:'바다로 향한다',target:'horizon'}]},
    {id:'dawn',type:'결말',name:'새벽의 왕위',note:'새 임금의 이름이 기록되는 순간, 멈춰 있던 시계가 움직였다.',links:['crown'],choices:[]},
    {id:'horizon',type:'결말',name:'왕관 없는 나라',note:'파편을 바다에 던진 그날부터 사람들은 스스로 하루의 시작을 정했다.',links:['port'],choices:[]}
  ];
  return world;
}
