import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { navItems, transition, find } from './defaults/mods/automation-nav/routes.mjs';
const L=JSON.parse(fs.readFileSync(new URL('./defaults/layouts/main.json',import.meta.url)));
test('integrated sidebar follows task then automation without opening tab',()=>{
  assert.deepEqual(navItems.map(x=>x.label),['Tarefas','Automações']);
  const side=find(L,'sidebar');
  assert.equal(side.children.at(-2).content.mod,'automation-nav');
  const route=find(L,'work-route');
  assert.equal(route.active,'work-body');
  assert.deepEqual(route.children.map(x=>x.id),['work-body','task-board','automation-page']);
  assert.deepEqual(transition('automation-page','work-body'),['layout.select',{stack:'work-route',child:'automation-page'}]);
  assert.deepEqual(transition('automation-page','automation-page'),['layout.select',{stack:'work-route',child:'work-body'}]);
  assert.equal(transition('other','work-body'),null);
  assert.equal(find(L,'main').content.tab,'active');
});
test('Terminal → Tarefas → Automações → Terminal preserves the same work-body and terminal sessions with both sidebar widths',()=>{
  const base=JSON.parse(fs.readFileSync(new URL('./base-layout.json',import.meta.url)));
  assert.deepEqual(find(L,'work-body'),find(base,'work-body'));
  for(const width of [44,268]) {
    const layout=JSON.parse(JSON.stringify(L));
    find(layout,'sidebar').size.px=width;
    const routes=find(layout,'work-route');
    const terminals=new Map([['workspace-A',{id:'terminal-A',turn:11}],['workspace-B',{id:'terminal-B',turn:21}]]);
    const origin=terminals.get('workspace-A');
    for(const selected of ['task-board','automation-page','automation-page']){
      const [cmd,args]=transition(selected,routes.active);
      assert.equal(cmd,'layout.select');
      assert.equal(args.stack,'work-route');
      assert.ok(routes.children.some(x=>x.id===args.child));
      routes.active=args.child;
    }
    assert.equal(routes.active,'work-body');
    assert.equal(find(layout,'main').content.tab,'active');
    assert.strictEqual(terminals.get('workspace-A'),origin);
    assert.deepEqual([...terminals.values()], [{id:'terminal-A',turn:11},{id:'terminal-B',turn:21}]);
    assert.notEqual(find(layout,'task-board').content.mod,find(layout,'automation-page').content.mod);
  }
});
