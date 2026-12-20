import {View,div,svg} from 'gpui-kit';
import {v_flex,h_flex} from 'gpui-base';
import {layout,run,theme} from 'herdr';
import {navItems,transition,find} from './routes.mjs';
export default class AutomationNav extends View {
  render() {
    const t=theme(), root=layout();
    const compact=(find(root,'sidebar')?.size?.px??Infinity)<160;
    const active=find(root,'work-route')?.active;
    return v_flex().size_full().bg(t.chrome).px(compact?4:8).text_size(13).gap(3)
      .children(navItems.map(item=>h_flex().id(item.id+'-nav').h(28).gap(9).px(compact?0:8)
        .items_center().rounded(7).text_color(active===item.id?t.foreground:t.muted)
        .when(active===item.id,el=>el.bg(t.raised))
        .when(compact,el=>el.justify_center().tooltip(item.label))
        .hover(el=>el.bg(t.hover)).cursor_pointer()
        .on_click(()=>{const command=transition(item.id,find(layout(),'work-route')?.active);if(command)run(...command);})
        .child(svg(`mods/workspace-chrome/${item.icon}.svg`).size(14).flex_none())
        .when(!compact,el=>el.child(div().child(item.label)))));
  }
}
