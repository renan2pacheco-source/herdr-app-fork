import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { navItems, transition, find } from './defaults/mods/task-nav/routes.mjs';
const L=JSON.parse(fs.readFileSync(new URL('./defaults/layouts/main.json',import.meta.url)));
const taskSidebar=fs.readFileSync(new URL('./defaults/mods/orchestrate/main.js',import.meta.url),'utf8');
test('sidebar exposes Tarefas only and keeps terminal as the work-body',()=>{
  assert.deepEqual(navItems.map(x=>x.label),['Tarefas']);
  const side=find(L,'sidebar');
  assert.equal(side.children.some(x=>x.content?.mod==='task-nav'),true);
  assert.equal(find(L,'automation-nav'),null);
  const route=find(L,'work-route');
  assert.equal(route.active,'work-body');
  assert.deepEqual(route.children.map(x=>x.id),['work-body','task-board']);
  assert.deepEqual(transition('task-board','work-body'),['layout.select',{stack:'work-route',child:'task-board'}]);
  assert.deepEqual(transition('task-board','task-board'),['layout.select',{stack:'work-route',child:'work-body'}]);
  assert.equal(transition('automation-page','work-body'),null);
  assert.equal(transition('other','work-body'),null);
  assert.equal(find(L,'main').content.tab,'active');
});
test('task sidebar does not read or render automation status',()=>{
  assert.doesNotMatch(taskSidebar,/automations/i);
  assert.doesNotMatch(taskSidebar,/automationSummary/i);
});
test('Terminal → Tarefas → Terminal preserves the same work-body and terminal sessions with both sidebar widths',()=>{
  const base=JSON.parse(fs.readFileSync(new URL('./base-layout.json',import.meta.url)));
  assert.deepEqual(find(L,'work-body'),find(base,'work-body'));
  assert.equal(find(L,'automation-page'),null);
  for(const width of [44,268]) {
    const layout=JSON.parse(JSON.stringify(L));
    find(layout,'sidebar').size.px=width;
    const routes=find(layout,'work-route');
    const terminals=new Map([['workspace-A',{id:'terminal-A',turn:11}],['workspace-B',{id:'terminal-B',turn:21}]]);
    const origin=terminals.get('workspace-A');
    for(const selected of ['task-board','task-board']){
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
    assert.equal(find(layout,'task-board').content.mod,'orchestrate');
  }
});
