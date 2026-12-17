import {test,expect} from 'bun:test';
import {runInNewContext} from 'node:vm';

test('Geoheat draws all stores only after explicit selection',async()=>{
  function element(){
    return {innerHTML:'',textContent:'',style:{},children:[] as any[],
      append(child:any){this.children.push(child)},setAttribute(){},querySelectorAll(){return []},
      replaceChildren(){this.children=[];this.innerHTML=''}};
  }
  const nodes=new Map<string,ReturnType<typeof element>>();
  const $=(key:string)=>{
    if(!nodes.has(key))nodes.set(key,element());
    return nodes.get(key)!;
  };
  const stores=['7745','6028','8958','8471','9493'].map((id,i)=>({
    id,point:[37+i/100,55],zones:i<3?[{minutes:30,polygons:[[[[37,55],[37,56],[38,56],[37,55]]]]}]:[]
  }));
  const source=await Bun.file(import.meta.dir+'/../public/geoheat.js').text();
  const open=runInNewContext(source+'\nopenGeoheat',{$,document:{createElement:element},
    esc:String,api:async()=>({snapshot:{updatedAt:Date.now(),stores}})});
  const markers=()=>Array.from($('geo-map').innerHTML.matchAll(/data-id="(\d+)"/g),m=>m[1]);
  await open('8958');
  expect(markers()).toEqual(['8958']);
  expect($('geo-map').innerHTML).toContain('<path d="M');
  for(const id of ['8471','9493']){
    $('geo-list').children.find(b=>b.textContent.startsWith(id)).onclick();
    expect(markers()).toEqual([id]);
    expect($('geo-map').innerHTML).not.toContain('fill-rule="evenodd"');
    expect($('geo-layers').children).toHaveLength(0);
  }
  $('geo-list').children[0].onclick();
  expect(markers()).toEqual(stores.map(s=>s.id));
  await open('9999');
  expect(markers()).toEqual([]);
});
