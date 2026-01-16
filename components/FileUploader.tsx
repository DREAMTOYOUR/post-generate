
import React, { useRef } from 'react';

interface FileUploaderProps {
  onUpload: (base64: string) => void;
  label: string;
  accept?: string;
}

const FileUploader: React.FC<FileUploaderProps> = ({ onUpload, label, accept = "image/*" }) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          onUpload(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div 
      onClick={() => inputRef.current?.click()}
      className="border-2 border-dashed border-slate-300 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer hover:border-blue-500 hover:bg-blue-50 transition-all group"
    >
      <input 
        type="file" 
        ref={inputRef} 
        onChange={handleFileChange} 
        className="hidden" 
        accept={accept}
      />
      <div className="bg-slate-100 p-4 rounded-full group-hover:bg-blue-100 transition-colors mb-4">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500 group-hover:text-blue-600"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
      </div>
      <p className="font-medium text-slate-700">{label}</p>
      <p className="text-sm text-slate-500 mt-1">PNG, JPG or WEBP (Max 10MB)</p>
    </div>
  );
};

export default FileUploader;
