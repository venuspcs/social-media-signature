
import React from "react";
import ReactDOM from "react-dom";
window.__submitted = [];
class App extends React.Component {
  constructor(p) { super(p); this.state = { v: "" }; }
  render() {
    var self = this;
    var v = this.state.v;
    window.__editorText = v;
    return React.createElement("form", { onSubmit: function (e) { e.preventDefault(); } },
      React.createElement("textarea", { "aria-label": "Add a comment…", placeholder: "Add a comment…", value: v, onChange: function (e) { self.setState({ v: e.target.value }); }, style: { width: 300, height: 60 } }),
      React.createElement("div", { role: "button", key: "post-" + v, tabIndex: 0, onClick: function () { window.__submitted.push(self.state.v); self.setState({ v: "" }); } }, "Post"));
  }
}
ReactDOM.render(React.createElement(App), document.getElementById("root"));

