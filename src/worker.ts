/// <reference lib="webworker" />

// 描画用ワーカ

import type { WorkerMessages } from "./App";

let osCanvasWorker: OffscreenCanvas | null = null;

// 描画設定用オブジェクト
// 基本的にブラウザ単位で授受すること
export interface RenderingOption { 
  brWidth: number
  brHeight: number
  brDvPixelRatio: number
  brCanvasOffsetX: number
  brCanvasOffsetY: number
  brCtPixelRatio: number
  // brScrollerWidth: number
  // brScrollerHeight: number

  ctVirtualWidth: number
  ctVirtualHeight: number
}

// 単位集
// dvPixel dpr掛けたピクセル canvasの実際の解像度と同じ
// brPixel ブラウザ側で取得できるピクセル
// ctPixel 仮想ピクセル単位 レンダリング時に用いる
// br * brct = ct
// br * brdv = dv
// ズーム時には brct をいじる

// 描画オプションを保存する用
// readonlyにして絶対にディープコピーさせる
let opt: Readonly<RenderingOption> = {
  brWidth: 0,
  brHeight: 0,
  brDvPixelRatio: 1,
  brCanvasOffsetX: 0,
  brCanvasOffsetY: 0,
  // brScrollerWidth: 0,
  // brScrollerHeight: 0,
  brCtPixelRatio: 1,

  ctVirtualWidth: 86400,
  ctVirtualHeight: 3000
}

// オプションが変更されたかを検知する
// 再描画時にシャローコピーを代入させることで、変更を検知する
let previousOpt = opt;

onmessage = (event: {
  data: WorkerMessages
}) => {
  const data = event.data;

  if (data.type === "Init") {
    const {
      canvas
    } = data;
    if (canvas) osCanvasWorker = canvas;
  }

  if (!osCanvasWorker) return;
  const ctx = osCanvasWorker.getContext("2d");
  if (!ctx) return;

  switch (data.type) {
    case "Init":
      break;
    case "Resize": {
      opt = {
        ...opt,
        ...data.option
      }

      osCanvasWorker.width = opt.brWidth * opt.brDvPixelRatio;
      osCanvasWorker.height = opt.brHeight * opt.brDvPixelRatio;
      break;
    }
    case "Scroll": {
      opt = {
        ...opt,
        ...data.option
      }
      break;
    }
    case "Zoom": {
      const oldBrCtPixelRatio = opt.brCtPixelRatio;
      const newBrCtPixelRatio = opt.brCtPixelRatio * Number(Math.exp(data.brDeltaY * 0.01).toFixed(4));

      opt = {
        ...opt,
        brCanvasOffsetX: (opt.brCanvasOffsetX + data.brWheelOffsetX) * oldBrCtPixelRatio / newBrCtPixelRatio - data.brWheelOffsetX,
        brCanvasOffsetY: (opt.brCanvasOffsetY + data.brWheelOffsetY) * oldBrCtPixelRatio / newBrCtPixelRatio - data.brWheelOffsetY,
        brCtPixelRatio: newBrCtPixelRatio
      }

      break;
    }
    case "Render": {
      if (previousOpt == opt) return;
      console.log("rerender")
      ctx.clearRect(0, 0, opt.ctVirtualWidth, opt.ctVirtualHeight);
      ctx.beginPath();

      if (!opt) return;

      ctx.fillStyle = `rgb(0, 128, 128)`;
      ctx.fillRect(
        200 / opt.brCtPixelRatio * opt.brDvPixelRatio - opt.brCanvasOffsetX * opt.brDvPixelRatio,
        200 / opt.brCtPixelRatio * opt.brDvPixelRatio - opt.brCanvasOffsetY * opt.brDvPixelRatio,
        100 / opt.brCtPixelRatio * opt.brDvPixelRatio, 100 / opt.brCtPixelRatio * opt.brDvPixelRatio
      );
      ctx.fillRect(
        400 / opt.brCtPixelRatio * opt.brDvPixelRatio - opt.brCanvasOffsetX * opt.brDvPixelRatio,
        400 / opt.brCtPixelRatio * opt.brDvPixelRatio - opt.brCanvasOffsetY * opt.brDvPixelRatio,
        100 / opt.brCtPixelRatio * opt.brDvPixelRatio, 100 / opt.brCtPixelRatio * opt.brDvPixelRatio
      );
      ctx.fillStyle = "black"
      ctx.fillRect(25, 25, 100, 100 / opt.brCtPixelRatio);
      ctx.clearRect(45, 45, 60, 60);
      ctx.strokeRect(50, 50, 50, 50);

      previousOpt = opt;
      break;
    }
    default:
      break;
  }

  // クライエント側に各種の変更を求める
  // 再描画によりキャンバスが消えるタイミングと描画のそれの間でズレが発生すると考えられるため要修正か
  switch (data.type) {
    case "Zoom":
      postMessage(self, {
        type: "SetScrollerZoom",
        brScrollerWidth: opt.ctVirtualWidth / opt.brCtPixelRatio,
        brScrollerHeight: opt.ctVirtualHeight / opt.brCtPixelRatio,
        brOffsetX: opt.brCanvasOffsetX,
        brOffsetY: opt.brCanvasOffsetY
      });
      break;
    case "Resize":
      postMessage(self, {
        type: "SetScrollerResize",
        brScrollerWidth: opt.ctVirtualWidth / opt.brCtPixelRatio,
        brScrollerHeight: opt.ctVirtualHeight / opt.brCtPixelRatio,
      });
      break;
    default:
      break;
  }
  
};

const postMessage = (self: Window & typeof globalThis, message: WorkerMessages) => {
  self.postMessage(message);
}