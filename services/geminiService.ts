
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { LayoutAnalysis } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Helper function for retrying failed API calls with exponential backoff.
 */
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;
      // Handle rate limits (429) or transient server errors (5xx)
      const isTransient = error.status === 429 || (error.status >= 500 && error.status <= 599);
      if (!isTransient || i === maxRetries - 1) break;
      const delay = Math.pow(2, i) * 1000 + Math.random() * 1000;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

/**
 * Analyzes a reference image to extract spatial layout and positioning.
 * Uses gemini-3-pro-preview for deep image understanding as requested.
 */
export async function analyzeLayout(base64Image: string): Promise<LayoutAnalysis> {
  return withRetry(async () => {
    const imagePart = {
      inlineData: {
        mimeType: 'image/png',
        data: base64Image.split(',')[1] || base64Image,
      },
    };

    const prompt = `
      Act as a professional UI layout analyzer. Analyze the spatial layout of this image.
      Extract the following elements and their relative positioning as percentages of the total image size (0-100).
      
      Elements to identify:
      1. 'heading': The primary title text area.
      2. 'description': The body/secondary text area.
      3. 'logo': Any branding or logo area.
      4. 'background': The main visual area that fills the background.

      For each element, provide:
      - Bounding Box (top, left, width, height) as percentages.
      - Alignment (left, center, or right).
      - fontSizeRatio (a decimal between 0.1 and 2.0 representing its relative size compared to a standard baseline).

      Ignore all colors, specific fonts, and the actual content of the image. Only provide the structural data.
      Also provide the 'aspectRatio' (width divided by height) of the original image.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: { parts: [imagePart, { text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            aspectRatio: { type: Type.NUMBER },
            elements: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING, enum: ['heading', 'description', 'logo', 'background'] },
                  box: {
                    type: Type.OBJECT,
                    properties: {
                      top: { type: Type.NUMBER },
                      left: { type: Type.NUMBER },
                      width: { type: Type.NUMBER },
                      height: { type: Type.NUMBER },
                    },
                    required: ['top', 'left', 'width', 'height'],
                  },
                  alignment: { type: Type.STRING, enum: ['left', 'center', 'right'] },
                  fontSizeRatio: { type: Type.NUMBER },
                },
                required: ['type', 'box', 'alignment', 'fontSizeRatio'],
              },
            },
          },
          required: ['aspectRatio', 'elements'],
        },
      },
    });

    const text = response.text;
    if (!text) throw new Error("No response from AI");
    return JSON.parse(text);
  });
}

/**
 * Generates a background image using the nano banana model.
 * Enhanced prompt for better artistic quality and text legibility.
 */
export async function generateBackground(prompt: string, heading: string, description: string, style: string = 'photorealistic'): Promise<string> {
  return withRetry(async () => {
    const contextStr = [heading, description].filter(Boolean).join(" and ");
    
    // Map style names to more descriptive prompt snippets
    const styleDescriptions: Record<string, string> = {
      'photorealistic': 'clean, high-end commercial photography, professional lighting',
      'abstract': 'abstract digital art, flowing shapes, soft gradients, artistic composition',
      'vector art': 'clean vector illustration, minimalist shapes, solid colors, modern flat design',
      '3d render': '3D architectural visualization, octane render, soft global illumination, clay render style',
      'minimalist': 'minimalist aesthetic, vast negative space, simple forms, zen-like calm'
    };

    const styleSnippet = styleDescriptions[style.toLowerCase()] || styleDescriptions['photorealistic'];
    
    const finalPrompt = prompt 
      ? `A high-quality professional background for a design project. Theme: ${prompt}. Style: ${styleSnippet}. The composition should be artistic yet clean. Avoid high-frequency noise or sharp small details. CRITICAL: NO TEXT, NO ALPHABET, NO WORDS in the image. Use a color palette that supports legibility.`
      : `A premium professional background image. Context: ${contextStr ? `This is for a design with content related to "${contextStr}".` : 'Create a visually stunning scene.'} Style: ${styleSnippet}. The image should have "copy space" (areas of lower detail) to ensure text readability. High resolution, 8k. NO TEXT IN THE IMAGE.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          { text: finalPrompt },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: "1:1",
        }
      }
    });

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
    }

    throw new Error("Failed to generate background image.");
  });
}

/**
 * Edits an existing background image based on a user prompt.
 */
export async function editBackground(currentImageBase64: string, editPrompt: string): Promise<string> {
  return withRetry(async () => {
    const imagePart = {
      inlineData: {
        mimeType: 'image/png',
        data: currentImageBase64.split(',')[1] || currentImageBase64,
      },
    };

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          imagePart,
          { text: `Enhance or modify this background image: ${editPrompt}. Maintain the same professional layout. Keep it clean for text overlays. DO NOT ADD ANY TEXT, LETTERS, OR WORDS.` },
        ],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
    }

    throw new Error("Failed to edit background image.");
  });
}
