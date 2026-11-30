/// <reference types="vite/client" />

import { SoulmateApi } from "../../shared/api";

declare global {
  interface Window {
    api: SoulmateApi;
  }
}

export {};
