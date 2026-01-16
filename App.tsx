
import React, { useState, useRef, useEffect } from 'react';
import { AppStep, LayoutAnalysis, UserContent, LayoutElement, FontWeight } from './types';
import { analyzeLayout, generateBackground, editBackground } from './services/geminiService';
import FileUploader from './components/FileUploader';
import DesignPreview from './components/DesignPreview';
import { toPng } from 'https://esm.sh/html-to-image@^1.11.11';

const BACKGROUND_STYLES = [
  { id: 'photorealistic', name: 'Photo' },
  { id: 'abstract', name: 'Abstract' },
  { id: 'vector art', name: 'Vector' },
  { id: '3d render', name: '3D Render' },
  { id: 'minimalist', name: 'Minimal' }
];

const FONT_WEIGHTS: { value: FontWeight; label: string }[] = [
  { value: '300', label: 'Light' },
  { value: '400', label: 'Regular' },
  { value: '600', label: 'SemiBold' },
  { value: '700', label: 'Bold' },
  { value: '900', label: 'Black' }
];

const App: React.FC = () => {
  const [step, setStep] = useState<AppStep>(AppStep.UPLOAD_REFERENCE);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<LayoutAnalysis | null>(null);
  const [content, setContent] = useState<UserContent>({
    heading: '',
    description: '',
    backgroundPrompt: '',
    style: 'photorealistic'
  });
  const [generatedBackground, setGeneratedBackground] = useState<string | null>(null);
  const [legibility, setLegibility] = useState({ blur: 4, dim: 0.3, textColor: 'white' as 'white' | 'black' });
  const [aiEditPrompt, setAiEditPrompt] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isRegeneratingBg, setIsRegeneratingBg] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'style' | 'text'>('style');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Check for API Key selection for Gemini 3 models
  useEffect(() => {
    const checkKey = async () => {
      if (window.aistudio) {
        const selected = await window.aistudio.hasSelectedApiKey();
        setHasKey(selected);
      } else {
        setHasKey(true); // Fallback for environments without the selector
      }
    };
    checkKey();
  }, []);

  const handleSelectKey = async () => {
    if (window.aistudio) {
      await window.aistudio.openSelectKey();
      setHasKey(true); // Proceed anyway to avoid race condition
    }
  };

  const handleReferenceUpload = async (base64: string) => {
    try {
      setError(null);
      setReferenceImage(base64);
      setStep(AppStep.ANALYZING);
      setLoadingMessage("Analyzing layout structure...");
      const result = await analyzeLayout(base64);
      setAnalysis(result);
      setStep(AppStep.INPUT_CONTENT);
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes("PERMISSION_DENIED") || err.message?.includes("403")) {
        setError("Permission Denied: Please ensure your API key is from a paid project and has access to Gemini 3 Pro Preview.");
        setHasKey(false);
      } else {
        setError(err.message || "Failed to analyze reference image. The image might be too large or invalid.");
      }
      setStep(AppStep.UPLOAD_REFERENCE);
    }
  };

  const handleGenerate = async () => {
    try {
      setError(null);
      setStep(AppStep.GENERATING_BACKGROUND);
      setLoadingMessage("Generating high-quality background...");
      const bg = await generateBackground(
        content.backgroundPrompt || '', 
        content.heading, 
        content.description,
        content.style
      );
      setGeneratedBackground(bg);
      setStep(AppStep.FINAL_RESULT);
    } catch (err: any) {
      if (err.message?.includes("429")) {
        setError("Rate limit reached. Please wait a moment and try again.");
      } else if (err.message?.includes("Requested entity was not found") || err.message?.includes("PERMISSION_DENIED")) {
        setError("Authentication failed or Permission Denied. Please select your paid API key.");
        setHasKey(false);
      } else {
        setError("Background generation failed: " + (err.message || "Unknown error"));
      }
      setStep(AppStep.INPUT_CONTENT);
    }
  };

  const handleRegenerateBgOnly = async () => {
    try {
      setError(null);
      setIsRegeneratingBg(true);
      const bg = await generateBackground(
        content.backgroundPrompt || '', 
        content.heading, 
        content.description,
        content.style
      );
      setGeneratedBackground(bg);
    } catch (err: any) {
      setError("Background regeneration failed: " + (err.message || "Unknown error"));
    } finally {
      setIsRegeneratingBg(false);
    }
  };

  const handleUpdateElements = (newElements: LayoutElement[]) => {
    if (analysis) {
      setAnalysis({ ...analysis, elements: newElements });
    }
  };

  const updateFontSize = (val: number) => {
    if (selectedIndex === null || !analysis) return;
    const newElements = [...analysis.elements];
    const el = { ...newElements[selectedIndex] };
    el.fontSizeRatio = Math.max(0.1, parseFloat(val.toFixed(2)));
    newElements[selectedIndex] = el;
    handleUpdateElements(newElements);
  };

  const updateFontWeight = (weight: FontWeight) => {
    if (selectedIndex === null || !analysis) return;
    const newElements = [...analysis.elements];
    const el = { ...newElements[selectedIndex] };
    el.fontWeight = weight;
    newElements[selectedIndex] = el;
    handleUpdateElements(newElements);
  };

  const handleAiEdit = async () => {
    if (!aiEditPrompt || !generatedBackground) return;
    try {
      setIsEditing(true);
      setError(null);
      const updatedBg = await editBackground(generatedBackground, aiEditPrompt);
      setGeneratedBackground(updatedBg);
      setAiEditPrompt('');
    } catch (err: any) {
      setError("AI Edit failed: " + (err.message || "Service unavailable"));
    } finally {
      setIsEditing(false);
    }
  };

  const downloadDesign = async () => {
    if (!previewRef.current) return;
    try {
      setIsDownloading(true);
      const dataUrl = await toPng(previewRef.current, { cacheBust: true, quality: 1.0 });
      const link = document.createElement('a');
      link.download = `rebuilt-design-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      setError("Failed to download image. Try taking a screenshot instead.");
    } finally {
      setIsDownloading(false);
    }
  };

  const reset = () => {
    setStep(AppStep.UPLOAD_REFERENCE);
    setReferenceImage(null);
    setAnalysis(null);
    setGeneratedBackground(null);
    setAiEditPrompt('');
    setError(null);
    setSelectedIndex(null);
  };

  const isGenerateDisabled = !content.heading && !content.description && !content.backgroundPrompt;

  // Requirement for Gemini 3 Preview models
  if (hasKey === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl p-8 text-center border border-slate-200">
          <div className="bg-amber-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#d97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/></svg>
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-4">API Key Required</h2>
          <p className="text-slate-600 mb-8 leading-relaxed">
            This app uses <strong>Gemini 3 Pro Preview</strong> for layout analysis. You must select an API key from a 
            <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-bold hover:underline ml-1">paid Google Cloud project</a> to continue.
          </p>
          <button 
            onClick={handleSelectKey}
            className="w-full bg-blue-600 text-white font-black py-4 rounded-2xl hover:bg-blue-700 transition-all shadow-xl shadow-blue-200 active:scale-95"
          >
            Select API Key
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 sticky top-0 z-50 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-lg">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>
            </div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-blue-700 to-indigo-700 bg-clip-text text-transparent">
              Layout Rebuilder
            </h1>
          </div>
          {step !== AppStep.UPLOAD_REFERENCE && (
            <button 
              onClick={reset}
              className="text-sm font-bold text-slate-500 hover:text-red-600 transition-colors flex items-center gap-2"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
              Start Over
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 mt-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-3 shadow-sm animate-in fade-in slide-in-from-top-4 duration-300">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12" y1="16" y2="16.01"/></svg>
            <div className="flex-1">
              <p className="font-bold text-sm">Action Required</p>
              <p className="text-sm opacity-90">{error}</p>
            </div>
            <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/></svg>
            </button>
          </div>
        )}

        {/* Step 1: Upload */}
        {step === AppStep.UPLOAD_REFERENCE && (
          <div className="max-w-2xl mx-auto text-center py-10">
            <h2 className="text-4xl font-black text-slate-900 mb-4 tracking-tight">Step 1: Upload Reference</h2>
            <p className="text-slate-600 mb-10 text-lg max-w-lg mx-auto">
              Choose an image with a layout you love. We'll use its exact spatial rules to create something entirely new.
            </p>
            <FileUploader onUpload={handleReferenceUpload} label="Drop reference image here" />
          </div>
        )}

        {/* Loading States */}
        {(step === AppStep.ANALYZING || step === AppStep.GENERATING_BACKGROUND) && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="relative w-24 h-24 mb-8">
              <div className="absolute inset-0 border-4 border-blue-100 rounded-full"></div>
              <div className="absolute inset-0 border-4 border-blue-600 rounded-full border-t-transparent animate-spin"></div>
              <div className="absolute inset-4 bg-blue-50 rounded-full flex items-center justify-center">
                 <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 animate-pulse"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              </div>
            </div>
            <h3 className="text-2xl font-bold text-slate-800 mb-2">{loadingMessage}</h3>
            <p className="text-slate-500 max-w-sm">Powered by Gemini advanced spatial reasoning models.</p>
          </div>
        )}

        {/* Step 2: Content Input */}
        {step === AppStep.INPUT_CONTENT && analysis && (
          <div className="grid lg:grid-cols-2 gap-10">
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><polyline points="16 5 21 5 21 10"/><line x1="9" x2="21" y1="15" y2="3"/></svg>
                  Layout Blueprint
                </h3>
                <div className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100 group">
                  <img src={referenceImage!} alt="Ref" className="w-full h-full object-contain opacity-40 grayscale transition-all group-hover:opacity-100 group-hover:grayscale-0" />
                  <div className="absolute inset-0 pointer-events-none">
                    {analysis.elements.map((el, i) => (
                      <div 
                        key={i}
                        className={`absolute border-2 border-blue-500/40 bg-blue-500/5 flex items-center justify-center`}
                        style={{
                          top: `${el.box.top}%`,
                          left: `${el.box.left}%`,
                          width: `${el.box.width}%`,
                          height: `${el.box.height}%`,
                        }}
                      >
                        <span className="text-[10px] font-bold text-blue-800 uppercase px-1.5 py-0.5 bg-white shadow-sm rounded border border-blue-100">{el.type}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200">
              <h3 className="text-2xl font-bold text-slate-900 mb-6">Replace Content</h3>
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Headline (Optional)</label>
                  <input type="text" className="w-full border-2 border-slate-100 bg-slate-50 rounded-xl px-4 py-3 focus:border-blue-500 outline-none transition-all font-medium" placeholder="E.g. The Future of Design" value={content.heading} onChange={(e) => setContent({...content, heading: e.target.value})} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Subtext / Body</label>
                  <textarea className="w-full border-2 border-slate-100 bg-slate-50 rounded-xl px-4 py-3 h-28 focus:border-blue-500 outline-none transition-all font-medium resize-none" placeholder="E.g. Rebuilding layouts with pixel-perfect precision using Gemini..." value={content.description} onChange={(e) => setContent({...content, description: e.target.value})} />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Visual Style</label>
                  <div className="flex flex-wrap gap-2">
                    {BACKGROUND_STYLES.map(s => (
                      <button
                        key={s.id}
                        onClick={() => setContent({...content, style: s.id})}
                        className={`px-4 py-2 rounded-full text-xs font-bold transition-all border-2 ${content.style === s.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-100 text-slate-500 hover:border-slate-200'}`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Background Vibe (Optional)</label>
                  <input 
                    type="text" 
                    className="w-full border-2 border-slate-100 bg-slate-50 rounded-xl px-4 py-3 focus:border-blue-500 outline-none transition-all text-sm" 
                    placeholder="E.g. Tokyo workspace at night..." 
                    value={content.backgroundPrompt} 
                    onChange={(e) => setContent({...content, backgroundPrompt: e.target.value})} 
                  />
                </div>
                <button 
                  onClick={handleGenerate} 
                  disabled={isGenerateDisabled} 
                  className="w-full bg-blue-600 text-white font-black py-5 rounded-2xl hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-blue-200 transition-all transform active:scale-95 text-lg"
                >
                  GENERATE REBUILD
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Final Result */}
        {step === AppStep.FINAL_RESULT && analysis && generatedBackground && (
          <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in zoom-in-95 duration-500">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl font-black text-slate-900 tracking-tight">Final Design</h2>
                <p className="text-slate-500 text-sm mt-1">Adjust contrast and effects to perfect your design.</p>
              </div>
              <div className="flex items-center gap-3">
                <button 
                  onClick={downloadDesign} 
                  disabled={isDownloading}
                  className="px-6 py-3 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 flex items-center gap-2 transition-all shadow-lg shadow-blue-200 active:scale-95"
                >
                  {isDownloading ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                  )}
                  Download PNG
                </button>
                <button onClick={() => setStep(AppStep.INPUT_CONTENT)} className="px-6 py-3 border-2 border-slate-200 text-slate-700 font-bold rounded-xl hover:bg-slate-50 transition-all">
                  Back to Prompt
                </button>
              </div>
            </div>

            <div className="grid lg:grid-cols-[1fr_360px] gap-8 items-start">
              <div ref={previewRef} className="rounded-2xl overflow-hidden shadow-2xl ring-1 ring-slate-200 relative group">
                <DesignPreview 
                  analysis={analysis} 
                  content={content} 
                  backgroundImage={generatedBackground} 
                  legibilitySettings={legibility}
                  referenceImage={referenceImage!}
                  onUpdateElements={handleUpdateElements}
                  selectedIndex={selectedIndex}
                  setSelectedIndex={setSelectedIndex}
                />
                
                {isRegeneratingBg && (
                  <div className="absolute inset-0 z-[100] bg-white/20 backdrop-blur-sm flex flex-col items-center justify-center animate-in fade-in duration-300">
                    <div className="bg-white/90 px-8 py-6 rounded-3xl shadow-2xl border border-blue-100 flex flex-col items-center gap-4">
                      <div className="w-12 h-12 border-4 border-blue-100 border-t-blue-600 rounded-full animate-spin"></div>
                      <span className="text-blue-900 font-black text-sm uppercase tracking-widest">Regenerating Background...</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <div className="bg-white p-1 rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
                  <div className="flex border-b border-slate-100 bg-slate-50">
                    <button 
                      onClick={() => setSidebarTab('style')}
                      className={`flex-1 py-4 text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${sidebarTab === 'style' ? 'bg-white text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2v20"/><path d="M12 12l8 8"/><path d="M20 12l-8 8"/><path d="M12 12L4 4"/><path d="M4 12l8-8"/></svg>
                      Style
                    </button>
                    <button 
                      onClick={() => setSidebarTab('text')}
                      className={`flex-1 py-4 text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${sidebarTab === 'text' ? 'bg-white text-blue-600' : 'text-slate-400 hover:text-slate-600'}`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>
                      Text
                    </button>
                  </div>

                  <div className="p-6">
                    {sidebarTab === 'style' ? (
                      <div className="space-y-6">
                        <div>
                          <label className="text-xs font-bold text-slate-500 mb-3 block uppercase tracking-widest">Visual Style & Background</label>
                          <div className="grid grid-cols-2 gap-2 mb-4">
                            {BACKGROUND_STYLES.map(s => (
                              <button
                                key={s.id}
                                onClick={() => setContent({...content, style: s.id})}
                                className={`px-2 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all border ${content.style === s.id ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-white border-slate-100 text-slate-400 hover:border-slate-200'}`}
                              >
                                {s.name}
                              </button>
                            ))}
                          </div>

                          <button 
                            onClick={handleRegenerateBgOnly}
                            disabled={isRegeneratingBg}
                            className="w-full bg-blue-600 text-white font-bold py-3 px-4 rounded-xl text-xs hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-100 disabled:bg-slate-300 active:scale-95"
                          >
                            {isRegeneratingBg ? (
                              <>
                                <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                Processing...
                              </>
                            ) : (
                              <>
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg>
                                Regenerate Background
                              </>
                            )}
                          </button>
                        </div>

                        <div className="pt-4 border-t border-slate-100">
                          <div className="flex justify-between text-xs font-bold text-slate-500 mb-2">
                            <span>BLUR INTENSITY</span>
                            <span>{legibility.blur}px</span>
                          </div>
                          <input 
                            type="range" min="0" max="25" 
                            value={legibility.blur} 
                            onChange={(e) => setLegibility({...legibility, blur: parseInt(e.target.value)})}
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-xs font-bold text-slate-500 mb-2">
                            <span>OVERLAY DIM</span>
                            <span>{Math.round(legibility.dim * 100)}%</span>
                          </div>
                          <input 
                            type="range" min="0" max="0.9" step="0.05"
                            value={legibility.dim} 
                            onChange={(e) => setLegibility({...legibility, dim: parseFloat(e.target.value)})}
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-500 mb-2 block uppercase tracking-widest">TEXT COLOR</label>
                          <div className="flex bg-slate-100 p-1 rounded-xl">
                            <button 
                              onClick={() => setLegibility({...legibility, textColor: 'white'})}
                              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${legibility.textColor === 'white' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500'}`}
                            >
                              White
                            </button>
                            <button 
                              onClick={() => setLegibility({...legibility, textColor: 'black'})}
                              className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${legibility.textColor === 'black' ? 'bg-slate-900 shadow-sm text-white' : 'text-slate-500'}`}
                            >
                              Black
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {selectedIndex !== null && analysis && (analysis.elements[selectedIndex].type === 'heading' || analysis.elements[selectedIndex].type === 'description') && (
                          <div className="p-4 bg-blue-50 rounded-xl border border-blue-100 animate-in fade-in slide-in-from-top-2 duration-300">
                             <label className="block text-[10px] font-black text-blue-700 uppercase tracking-widest mb-3">Refine Selected Text</label>
                             <div className="space-y-4">
                                <div>
                                  <div className="flex justify-between text-[10px] font-bold text-blue-600 mb-1">
                                    <span>FONT SIZE</span>
                                    <span>{(analysis.elements[selectedIndex].fontSizeRatio * 10).toFixed(1)}</span>
                                  </div>
                                  <input 
                                    type="range" min="0.1" max="5.0" step="0.1"
                                    value={analysis.elements[selectedIndex].fontSizeRatio} 
                                    onChange={(e) => updateFontSize(parseFloat(e.target.value))}
                                    className="w-full accent-blue-600 cursor-pointer"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-blue-600 mb-2">FONT WEIGHT</label>
                                  <div className="grid grid-cols-3 gap-1">
                                    {FONT_WEIGHTS.map(w => (
                                      <button
                                        key={w.value}
                                        onClick={() => updateFontWeight(w.value)}
                                        className={`px-1 py-1.5 rounded-md text-[9px] font-bold border transition-all ${analysis.elements[selectedIndex!].fontWeight === w.value ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-blue-200 text-blue-600 hover:bg-blue-100'}`}
                                      >
                                        {w.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                             </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Headline (Optional)</label>
                          <input 
                            type="text" 
                            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:border-blue-500 outline-none font-medium" 
                            value={content.heading} 
                            onChange={(e) => setContent({...content, heading: e.target.value})} 
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Subtext</label>
                          <textarea 
                            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:border-blue-500 outline-none font-medium h-32 resize-none" 
                            value={content.description} 
                            onChange={(e) => setContent({...content, description: e.target.value})} 
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="bg-slate-900 p-6 rounded-2xl shadow-xl border border-slate-800">
                  <h4 className="text-white font-bold mb-3 flex items-center gap-2 text-sm">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-400"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>
                    AI Magic Edit
                  </h4>
                  <p className="text-[10px] text-slate-400 mb-3 leading-relaxed">Modify the generated background with a text instruction.</p>
                  <div className="space-y-3">
                    <input 
                      type="text" 
                      value={aiEditPrompt}
                      onChange={(e) => setAiEditPrompt(e.target.value)}
                      placeholder="E.g. add a golden sunset..."
                      className="w-full bg-slate-800 border border-slate-700 text-white placeholder-slate-500 rounded-xl px-4 py-2.5 text-xs outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      disabled={isEditing}
                    />
                    <button 
                      onClick={handleAiEdit}
                      disabled={isEditing || !aiEditPrompt}
                      className="w-full bg-blue-600 text-white font-bold py-3 rounded-xl text-xs hover:bg-blue-700 disabled:bg-slate-800 disabled:text-slate-500 transition-all flex items-center justify-center gap-2 border border-blue-500/20"
                    >
                      {isEditing ? (
                        <>
                          <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                          Processing...
                        </>
                      ) : 'Update Background'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
