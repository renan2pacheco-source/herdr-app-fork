import { View, div } from "gpui-kit";
import { theme } from "herdr";

export default class AutomationPage extends View {
  render() {
    const t = theme();
    return div().size_full().bg(t.background).text_color(t.muted).p(18)
      .child("Automações desligadas");
  }
}
