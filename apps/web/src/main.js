import { jsx as _jsx } from "react/jsx-runtime";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ProveedorMontos } from "./componentes/montos";
import "./estilos.css";
createRoot(document.getElementById("raiz")).render(_jsx(StrictMode, { children: _jsx(ProveedorMontos, { children: _jsx(App, {}) }) }));
