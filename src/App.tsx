"use client"

import { useEffect, useRef, useState } from "react"
import type { MouseEventHandler } from "react"
import type { RenderingOption } from "./worker.ts";

export type OmitableRenderingOption = { [K in keyof RenderingOption]?: RenderingOption[K] }

export type WorkerMessages = WorkerInitMessage | WorkerResizeMessage | FromWorkerSetScrollerZoomMessage | FromWorkerSetScrollerResizeMessage | WorkerZoomMessage |WorkerRendeRequestMessage;

export interface WorkerMessageBase {
  type: string
}

export interface WorkerInitMessage {
  type: "Init"
  canvas: OffscreenCanvas
}

export interface WorkerResizeMessage {
  type: "Resize" | "Scroll"
  option: OmitableRenderingOption
}

export interface FromWorkerSetScrollerZoomMessage {
  type: "SetScrollerZoom"
  brScrollerWidth: number
  brScrollerHeight: number
  brOffsetX: number
  brOffsetY: number
}

export interface FromWorkerSetScrollerResizeMessage {
  type: "SetScrollerResize"
  brScrollerWidth: number
  brScrollerHeight: number
  // brOffsetX: number
  // brOffsetY: number
}

export interface WorkerRendeRequestMessage {
  type: "Render"
}

export interface WorkerZoomMessage {
  type: "Zoom"
  brDeltaX: number
  brDeltaY: number
  brWheelOffsetX: number
  brWheelOffsetY: number

}

export interface ClientOption {
  scrollerWidth: number
  scrollerHeight: number
}

let isInitCalled = false;

export default function Page() {

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const scrollParentRef = useRef<HTMLDivElement>(null);

  const currentStatus = useRef<Record<string, unknown>>({});

  const [clientOption, setClientOption] = useState<ClientOption>({
    scrollerWidth: 0,
    scrollerHeight: 0
  });

  useEffect(() => {

    if (isInitCalled) return;
    console.log(isInitCalled)

    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    });

    const postMessage = (message: WorkerMessages, transfer?: Transferable[]) => {
      if (transfer) {worker.postMessage(message, transfer); return;};
      (worker as Worker).postMessage(message);
    };

    const canvasElm = canvasRef.current;
    if (!canvasElm) return;

    const offscreen = canvasElm.transferControlToOffscreen();

    postMessage({
      type: "Init",
      canvas: offscreen
    }, [offscreen]);


    // イベントリスナ各種

    const eventAbortController = new AbortController();

    // リサイズ

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;

      const canvasElm = canvasRef.current;
      if (!canvasElm) return;
      const directionIsHorizontal = getComputedStyle(canvasElm).writingMode.startsWith("horizontal");
      const dpr = window.devicePixelRatio || 1;

      const cbSize = entry.contentBoxSize[0];
      if (!cbSize) return;

      postMessage({
        type: "Resize",
        option: {
          brWidth: directionIsHorizontal ? cbSize.inlineSize : cbSize.blockSize,
          brHeight: directionIsHorizontal ? cbSize.blockSize : cbSize.inlineSize,
          brDvPixelRatio: dpr
        }
      });
    });

    const viewportElm = viewportRef.current;
    if (!viewportElm) return;
    resizeObserver.observe(viewportElm);

    // スクロール

    const scrollParentElm = scrollParentRef.current;
    if (!scrollParentElm) return;

    scrollParentElm.addEventListener("scroll", () => {
      if (currentStatus.current.willIgnoreScrollEvent) {
        currentStatus.current.willIgnoreScrollEvent = false;
        return;
      }
      
      const scrollParentElm = scrollParentRef.current;
      if (!scrollParentElm) return;

      postMessage({
        type: "Scroll",
        option: {
          brCanvasOffsetX: scrollParentElm.scrollLeft,
          brCanvasOffsetY: scrollParentElm.scrollTop
        }
      });
      
    }, {
      passive: true,
      signal: eventAbortController.signal
    });

    viewportElm.addEventListener("pointerdown", (e) => {
      console.log(e)
    }, {
      passive: true,
      signal: eventAbortController.signal
    });

    // トラックパッド ピンチ
    
    viewportElm.addEventListener("wheel", (e) => {
      if (e.ctrlKey) {
        e.preventDefault()

        const viewportElm = viewportRef.current;
        if (!viewportElm) return;
        const rect = viewportElm.getBoundingClientRect()
        
        postMessage({
          type: "Zoom",
          brDeltaX: e.deltaX,
          brDeltaY: e.deltaY,
          brWheelOffsetX: e.clientX - rect.left,
          brWheelOffsetY: e.clientY - rect.top
        });

      }
    }, {
      passive: false,
      signal: eventAbortController.signal
    });

    // クライエント変更要求対応

    worker.addEventListener("message", (e: {data: WorkerMessages}) => {
      const data = e.data;
      if (data.type === "SetScrollerZoom") {
        setClientOption({
          ...clientOption,
          scrollerWidth: data.brScrollerWidth,
          scrollerHeight: data.brScrollerHeight
        })

        const scrollParentElm = scrollParentRef.current;
        if (!scrollParentElm) return;
        scrollParentElm.scrollTo({
          top: data.brOffsetY,
          left: data.brOffsetX,
          behavior: "instant"
        });
        currentStatus.current.willIgnoreScrollEvent = true;
      }

      if (data.type === "SetScrollerResize") {
        setClientOption({
          ...clientOption,
          scrollerWidth: data.brScrollerWidth,
          scrollerHeight: data.brScrollerHeight
        })
      }
    }, {signal: eventAbortController.signal});

    // アニメーションフレームとの同期用
    // フレームレート以上の回数再描画させない
    // 描画がディスプレイのリフレッシュに間に合わないからかチラつくので要修正か
    function rerender() {
      postMessage({
        type: "Render"
      });
      currentStatus.current.currentAFID = requestAnimationFrame(rerender);
    };
    requestAnimationFrame(rerender);


    return () => {

      isInitCalled = true
    };
  }, [clientOption]);

  const onClick: MouseEventHandler<HTMLDivElement> = (e) => {
    console.log(e.clientX)
  }

  return (
    <>
      <figure
        className="viewer"
        style={{
          width: "100%",
          height: "100%",
          position: "absolute",
          top: 0,
          zIndex: 0,
        }}
      >

        <div
          className="viewport"

          ref={viewportRef}
          onClick={onClick}
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            display: "block",
            touchAction: "none"
          }}
        >
          <div
            className="scrollRarent"
            ref={scrollParentRef}
            style={{
              overflow: "scroll",
              zIndex: 100,
              "overscrollBehavior": "none",
              touchAction: "none",
              willChange: "transform"
            }}
          >
            <div
              className="scroller"
              ref={scrollerRef}
              style={{
                background: "transparent",
                width: `${clientOption.scrollerWidth}px`,
                height: `${clientOption.scrollerHeight}px`,
                touchAction: "none"
              }}
            >
            </div>
          </div>

          <canvas
            className="containts"
            ref={canvasRef}
            id=""
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: -1,
              display: "block",
              width: "100%",
              height: "100%",
              overflow: "hidden",
            }}
          >
          </canvas>
        </div>
      </figure>
    </>
  )
};