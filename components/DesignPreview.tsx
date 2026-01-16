
import React, { useRef, useEffect } from 'react';
import { LayoutAnalysis, UserContent, LayoutElement } from '../types';

interface DesignPreviewProps {
  analysis: LayoutAnalysis;
  content: UserContent;
  backgroundImage: string;
  referenceImage: string;
  legibilitySettings?: {
    blur: number;
    dim: number;
    textColor: 'white' | 'black';
  };
  onUpdateElements?: (elements: LayoutElement[]) => void;
  selectedIndex: number | null;
  setSelectedIndex: (index: number | null) => void;
}

type ManipulationMode = 'none' | 'drag' | 'resize' | 'rotate';

const DesignPreview: React.FC<DesignPreviewProps> = ({ 
  analysis, 
  content, 
  backgroundImage,
  referenceImage,
  legibilitySettings = { blur: 8, dim: 0.3, textColor: 'white' },
  onUpdateElements,
  selectedIndex,
  setSelectedIndex
}) => {
  const { blur, dim, textColor } = legibilitySettings;
  const containerRef = useRef<HTMLDivElement>(null);
  const [manipulation, setManipulation] = React.useState<{
    mode: ManipulationMode;
    initialX: number;
    initialY: number;
    initialBox: any;
    initialRotation: number;
    resizeHandle?: string;
  }>({ mode: 'none', initialX: 0, initialY: 0, initialBox: {}, initialRotation: 0 });

  const elements = analysis.elements;

  const startManipulation = (clientX: number, clientY: number, index: number, mode: ManipulationMode, handle?: string) => {
    setSelectedIndex(index);
    const el = elements[index];
    setManipulation({
      mode,
      initialX: clientX,
      initialY: clientY,
      initialBox: { ...el.box },
      initialRotation: el.rotation || 0,
      resizeHandle: handle
    });
  };

  const handleMouseDown = (e: React.MouseEvent, index: number, mode: ManipulationMode, handle?: string) => {
    e.stopPropagation();
    startManipulation(e.clientX, e.clientY, index, mode, handle);
  };

  const handleTouchStart = (e: React.TouchEvent, index: number, mode: ManipulationMode, handle?: string) => {
    e.stopPropagation();
    const touch = e.touches[0];
    startManipulation(touch.clientX, touch.clientY, index, mode, handle);
  };

  useEffect(() => {
    const handleMove = (clientX: number, clientY: number) => {
      if (manipulation.mode === 'none' || selectedIndex === null || !containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const dx = ((clientX - manipulation.initialX) / rect.width) * 100;
      const dy = ((clientY - manipulation.initialY) / rect.height) * 100;
      
      const newElements = [...elements];
      const el = { ...newElements[selectedIndex] };
      const box = { ...manipulation.initialBox };

      if (manipulation.mode === 'drag') {
        el.box = {
          ...box,
          left: box.left + dx,
          top: box.top + dy
        };
      } else if (manipulation.mode === 'resize') {
        const handle = manipulation.resizeHandle || '';
        
        if (handle.includes('right')) {
          el.box.width = Math.max(2, box.width + dx);
        } else if (handle.includes('left')) {
          const newWidth = Math.max(2, box.width - dx);
          el.box.left = box.left + (box.width - newWidth);
          el.box.width = newWidth;
        }

        if (handle.includes('bottom')) {
          el.box.height = Math.max(2, box.height + dy);
        } else if (handle.includes('top')) {
          const newHeight = Math.max(2, box.height - dy);
          el.box.top = box.top + (box.height - newHeight);
          el.box.height = newHeight;
        }
      } else if (manipulation.mode === 'rotate') {
        const centerX = rect.left + (box.left + box.width / 2) * (rect.width / 100);
        const centerY = rect.top + (box.top + box.height / 2) * (rect.height / 100);
        const angle = Math.atan2(clientY - centerY, clientX - centerX) * (180 / Math.PI) + 90;
        el.rotation = Math.round(angle);
      }

      newElements[selectedIndex] = el;
      onUpdateElements?.(newElements);
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (manipulation.mode !== 'none') {
        // Prevent scrolling while dragging elements
        e.preventDefault();
      }
      handleMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    const handleUp = () => {
      setManipulation(prev => ({ ...prev, mode: 'none' }));
    };

    if (manipulation.mode !== 'none') {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', handleUp);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', handleUp);
    };
  }, [manipulation, selectedIndex, elements, onUpdateElements]);

  const updateFontSize = (delta: number) => {
    if (selectedIndex === null) return;
    const newElements = [...elements];
    const el = { ...newElements[selectedIndex] };
    el.fontSizeRatio = Math.max(0.1, parseFloat((el.fontSizeRatio + delta).toFixed(2)));
    newElements[selectedIndex] = el;
    onUpdateElements?.(newElements);
  };

  return (
    <div 
      ref={containerRef}
      className="relative w-full bg-white shadow-2xl rounded-lg overflow-hidden border border-slate-200 select-none cursor-default touch-none"
      style={{ aspectRatio: analysis.aspectRatio.toString() }}
      onClick={() => setSelectedIndex(null)}
    >
      {/* Background Layer */}
      {elements.filter(e => e.type === 'background').map((el, idx) => (
        <div 
          key={`bg-${idx}`}
          className="absolute inset-0 z-0 overflow-hidden pointer-events-none"
          style={{
            top: `${el.box.top}%`,
            left: `${el.box.left}%`,
            width: `${el.box.width}%`,
            height: `${el.box.height}%`,
          }}
        >
          <img 
            src={backgroundImage} 
            alt="Generated Background" 
            className="w-full h-full object-cover transition-all duration-500"
            style={{ 
              filter: `blur(${blur}px) brightness(${1 - dim})`,
              transform: blur > 0 ? 'scale(1.05)' : 'scale(1)' 
            }}
          />
        </div>
      ))}

      {/* Foreground Content Layer */}
      {elements.map((el, idx) => {
        if (el.type === 'background') return null;
        
        if (el.type === 'heading' && !content.heading) return null;
        if (el.type === 'description' && !content.description) return null;
        
        const isSelected = selectedIndex === idx;
        const isDark = textColor === 'black';
        const colorClass = isDark ? 'text-slate-900' : 'text-white';
        const shadowClass = isDark ? 'drop-shadow-[0_2px_4px_rgba(255,255,255,0.3)]' : 'drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]';

        const style: React.CSSProperties = {
          position: 'absolute',
          top: `${el.box.top}%`,
          left: `${el.box.left}%`,
          width: `${el.box.width}%`,
          height: `${el.box.height}%`,
          textAlign: el.alignment,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: el.alignment === 'center' ? 'center' : el.alignment === 'right' ? 'flex-end' : 'flex-start',
          zIndex: isSelected ? 50 : 20,
          transform: `rotate(${el.rotation || 0}deg)`,
          cursor: isSelected ? (manipulation.mode === 'drag' ? 'grabbing' : 'move') : 'pointer',
          transition: manipulation.mode === 'none' ? 'all 0.15s cubic-bezier(0.4, 0, 0.2, 1)' : 'none'
        };

        return (
          <div 
            key={idx} 
            style={style} 
            className={`group ${isSelected ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-transparent' : 'hover:ring-1 hover:ring-blue-300/50'}`}
            onMouseDown={(e) => handleMouseDown(e, idx, 'drag')}
            onTouchStart={(e) => handleTouchStart(e, idx, 'drag')}
          >
            {/* Quick Actions Bar */}
            {isSelected && (
              <div className="absolute -top-14 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-white p-1.5 rounded-xl shadow-2xl border border-slate-200 z-[100] animate-in fade-in slide-in-from-bottom-2 duration-200">
                <button 
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); updateFontSize(-0.1); }}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14"/></svg>
                </button>
                <div className="px-2 flex flex-col items-center">
                  <span className="text-[9px] font-black text-slate-400 uppercase leading-none mb-0.5">Size</span>
                  <span className="text-xs font-bold text-slate-700 tabular-nums leading-none">{(el.fontSizeRatio * 10).toFixed(0)}</span>
                </div>
                <button 
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); updateFontSize(0.1); }}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                </button>
              </div>
            )}

            {/* Rotation Handle */}
            {isSelected && (
              <div 
                className="absolute -top-10 left-1/2 -translate-x-1/2 w-8 h-8 bg-white border-2 border-blue-600 rounded-full cursor-alias flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform"
                onMouseDown={(e) => handleMouseDown(e, idx, 'rotate')}
                onTouchStart={(e) => handleTouchStart(e, idx, 'rotate')}
              >
                <div className="w-0.5 h-4 bg-blue-600 absolute bottom-full"></div>
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M21 21v-5h-5"/></svg>
              </div>
            )}

            {/* Resize Handles */}
            {isSelected && (
              <>
                <div onMouseDown={(e) => handleMouseDown(e, idx, 'resize', 'top-left')} onTouchStart={(e) => handleTouchStart(e, idx, 'resize', 'top-left')} className="absolute -top-2 -left-2 w-4 h-4 bg-white border-2 border-blue-600 cursor-nw-resize shadow-sm z-50 rounded-sm" />
                <div onMouseDown={(e) => handleMouseDown(e, idx, 'resize', 'top-right')} onTouchStart={(e) => handleTouchStart(e, idx, 'resize', 'top-right')} className="absolute -top-2 -right-2 w-4 h-4 bg-white border-2 border-blue-600 cursor-ne-resize shadow-sm z-50 rounded-sm" />
                <div onMouseDown={(e) => handleMouseDown(e, idx, 'resize', 'bottom-left')} onTouchStart={(e) => handleTouchStart(e, idx, 'resize', 'bottom-left')} className="absolute -bottom-2 -left-2 w-4 h-4 bg-white border-2 border-blue-600 cursor-sw-resize shadow-sm z-50 rounded-sm" />
                <div onMouseDown={(e) => handleMouseDown(e, idx, 'resize', 'bottom-right')} onTouchStart={(e) => handleTouchStart(e, idx, 'resize', 'bottom-right')} className="absolute -bottom-2 -right-2 w-4 h-4 bg-white border-2 border-blue-600 cursor-se-resize shadow-sm z-50 rounded-sm" />
              </>
            )}

            {el.type === 'logo' && (
              <div className="w-full h-full overflow-hidden rounded-lg pointer-events-none">
                <div className="relative w-full h-full">
                  <img 
                    src={referenceImage} 
                    alt="Extracted Logo" 
                    className="absolute max-w-none"
                    style={{
                      width: `${100 * (100 / el.box.width)}%`,
                      height: `${100 * (100 / el.box.height)}%`,
                      left: `-${el.box.left * (100 / el.box.width)}%`,
                      top: `-${el.box.top * (100 / el.box.height)}%`,
                      objectFit: 'contain',
                      filter: isDark ? 'brightness(0.1)' : 'none'
                    }}
                  />
                </div>
              </div>
            )}

            {el.type === 'heading' && (
              <h1 
                className={`font-black leading-[1.1] ${colorClass} ${shadowClass} tracking-tight w-full pointer-events-none select-none`}
                style={{ 
                  fontSize: `${el.fontSizeRatio * 2.8}rem`,
                  fontWeight: el.fontWeight || '900'
                }}
              >
                {content.heading}
              </h1>
            )}

            {el.type === 'description' && (
              <p 
                className={`leading-relaxed font-semibold ${colorClass} ${shadowClass} w-full pointer-events-none select-none`}
                style={{ 
                  fontSize: `${el.fontSizeRatio * 1.25}rem`,
                  fontWeight: el.fontWeight || '600'
                }}
              >
                {content.description}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default DesignPreview;
