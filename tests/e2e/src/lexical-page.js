
import { createEditor, $getRoot } from "lexical";
import { registerRichText, HeadingNode, QuoteNode } from "@lexical/rich-text";
import { createEmptyHistoryState, registerHistory } from "@lexical/history";
window.__submitted = [];
var root = document.getElementById("box");
var editor = createEditor({ namespace: "t", nodes: [HeadingNode, QuoteNode], onError: function (e) { console.error("LEXICAL ERR " + e); } });
editor.setRootElement(root);
registerRichText(editor);
registerHistory(editor, createEmptyHistoryState(), 300);
var btn = document.getElementById("btn");
function text() { return editor.getEditorState().read(function () { return $getRoot().getTextContent(); }); }
editor.registerUpdateListener(function () { var t = text(); window.__editorText = t; btn.setAttribute("aria-disabled", t.length ? "false" : "true"); });
btn.addEventListener("click", function () { if (btn.getAttribute("aria-disabled") === "true") return; window.__submitted.push(text()); });

