import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface Code128BarcodeProps {
  value: string;
  height?: number;
  className?: string;
}

export function Code128Barcode({ value, height = 64, className = '' }: Code128BarcodeProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        displayValue: true,
        font: 'JetBrains Mono, monospace',
        fontSize: 13,
        textMargin: 6,
        height,
        width: 2,
        margin: 8,
        background: '#FFFFFF',
        lineColor: '#112426',
      });
    } catch (err) {
      console.error('Barcode render error:', err);
    }
  }, [value, height]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Code-128 barcode for ${value}`}
      className={`max-w-full h-auto block mx-auto ${className}`}
    />
  );
}
