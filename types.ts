
export interface BoundingBox {
  top: number; // percentage 0-100
  left: number; // percentage 0-100
  width: number; // percentage 0-100
  height: number; // percentage 0-100
}

export type FontWeight = '300' | '400' | '600' | '700' | '900';

export interface LayoutElement {
  type: 'heading' | 'description' | 'logo' | 'background';
  box: BoundingBox;
  alignment: 'left' | 'center' | 'right';
  fontSizeRatio: number; // relative size factor
  fontWeight?: FontWeight; 
  rotation?: number; // degrees
}

export interface LayoutAnalysis {
  elements: LayoutElement[];
  aspectRatio: number; // width/height
}

export interface UserContent {
  heading: string;
  description: string;
  logoUrl?: string;
  backgroundPrompt?: string;
  style: string;
}

export enum AppStep {
  UPLOAD_REFERENCE,
  ANALYZING,
  INPUT_CONTENT,
  GENERATING_BACKGROUND,
  FINAL_RESULT
}
