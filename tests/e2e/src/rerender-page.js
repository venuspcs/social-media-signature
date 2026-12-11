
import React from "react";
import ReactDOM from "react-dom";
window.__submitted = [];
var cfg = window.__cfg;
function readBlocks(el) {
  var lines = [], run = null;
  function flush() { if (run !== null) lines.push(run); run = null; }
  el.childNodes.forEach(function (n) {
    if (n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName)) { flush(); lines.push(n.textContent); }
    else if (n.nodeType === 3) run = (run || "") + n.nodeValue;
    else if (n.nodeType === 1 && n.tagName === "BR") { if (run === null) run = ""; flush(); }
    else run = (run || "") + n.textContent;
  });
  flush();
  return lines.join("\n");
}
class App extends React.Component {
  constructor(p) { super(p); this.state = { v: "" }; this.ce = React.createRef(); }
  read() { return cfg.kind === "ce" ? readBlocks(this.ce.current) : this.state.v; }
  render() {
    var self = this;
    var v = this.state.v;
    window.__editorText = v;
    var box;
    if (cfg.kind === "ce") {
      box = React.createElement("div", Object.assign({ ref: this.ce, contentEditable: true, suppressContentEditableWarning: true, style: { minHeight: 40, width: 300, border: "1px solid #888" }, onInput: function () { self.setState({ v: self.read() }); } }, cfg.boxAttrs || {}));
    } else {
      box = React.createElement("textarea", Object.assign({ value: v, onChange: function (e) { self.setState({ v: e.target.value }); }, style: { width: 300, height: 60 } }, cfg.boxAttrs || {}));
    }
    var btnProps = Object.assign({ key: cfg.rerender ? "post-" + v : "post", onClick: function () { window.__submitted.push(self.read()); if (cfg.kind === "ce") self.ce.current.innerText = ""; self.setState({ v: "" }); } }, cfg.btnAttrs || {});
    var btn = React.createElement(cfg.btnTag || "button", btnProps, cfg.btnText || "Post");
    if (cfg.btnWrapTag) btn = React.createElement(cfg.btnWrapTag, { key: "bw" }, btn);
    var inner = [box, btn];
    if (cfg.wrapperTag) inner = [React.createElement(cfg.wrapperTag, { key: "wt" }, inner)];
    if (cfg.heading) inner.unshift(React.createElement("h2", { key: "h" }, cfg.heading));
    if (cfg.wrapperClass) inner = [React.createElement("div", { className: cfg.wrapperClass, key: "w" }, inner)];
    var wrapperProps = cfg.dialog ? { role: "dialog" } : {};
    return React.createElement("div", wrapperProps, inner);
  }
}
ReactDOM.render(React.createElement(App), document.getElementById("root"));

