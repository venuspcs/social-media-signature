
import React from "react";
import ReactDOM from "react-dom";
import { Editor, EditorState } from "draft-js";
window.__submitted = [];
var cfg = window.__cfg || {};
class App extends React.Component {
  constructor(p) { super(p); this.state = { es: EditorState.createEmpty() }; this.onChange = (es) => this.setState({ es }); this.onClick = () => { if (cfg.rerender === false) {} window.__submitted.push(this.state.es.getCurrentContent().getPlainText("\n")); }; }
  render() {
    var has = this.state.es.getCurrentContent().hasText();
    window.__editorText = this.state.es.getCurrentContent().getPlainText("\n");
    var wrapAttrs = cfg.wrapAttrs || { "data-testid": "tweetTextarea_0" };
    var btnAttrs = Object.assign({ key: cfg.rerender ? "b" + this.state.es.getCurrentContent().getPlainText() : "b", onClick: this.onClick }, cfg.btnAttrs || { "data-testid": "tweetButtonInline", type: "button" });
    if ((cfg.btnTag || "button") === "button") btnAttrs.disabled = !has; else btnAttrs["aria-disabled"] = has ? "false" : "true";
    return React.createElement("section", null,
      React.createElement("div", wrapAttrs, React.createElement(Editor, { editorState: this.state.es, onChange: this.onChange, placeholder: cfg.placeholder || "Post your reply", role: "textbox" })),
      React.createElement(cfg.btnTag || "button", btnAttrs, cfg.btnText || "Reply"));
  }
}
ReactDOM.render(React.createElement(App), document.getElementById("root"));

