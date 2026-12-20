export const navItems = [
  {id:'task-board', label:'Tarefas', icon:'file-text'},
  {id:'automation-page', label:'Automações', icon:'clock'},
];
export function find(node,id) {
  if(node?.id===id) return node;
  for (const child of node?.children??[]) {const match=find(child,id);if(match)return match;}
  return null;
}
export function transition(selected,current) {
  if(!navItems.some(x=>x.id===selected))return null;
  return ['layout.select',{stack:'work-route',child:current===selected?'work-body':selected}];
}
