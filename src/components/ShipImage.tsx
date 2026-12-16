import { useState } from 'react';
import { Ship } from 'lucide-react';
import { SHIP_CLASSES, ShipClassId } from '../shared/maritime';
import coasterImg from '../assets/images/ship_coaster_1797419888276.jpg';
import handimaxImg from '../assets/images/ship_handimax_1797419888253.jpg';
import panamaxImg from '../assets/images/ship_panamax_1797419888683.jpg';
import ulcvImg from '../assets/images/ship_ulcv_1797419888745.jpg';

export const SHIP_IMAGE_PATHS: Record<ShipClassId, string> = {
  coaster: coasterImg,
  handimax: handimaxImg,
  panamax: panamaxImg,
  ulcv: ulcvImg,
};

interface ShipImageProps {
  classId: ShipClassId;
  alt?: string;
  className?: string;
}

export function ShipImage({ classId, alt, className = '' }: ShipImageProps) {
  const [failed, setFailed] = useState(false);
  const spec = SHIP_CLASSES[classId];

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-200 to-slate-300 dark:from-[#0f2233] dark:to-[#1a344c] text-slate-700 dark:text-slate-300 ${className}`}
      >
        <Ship className="w-10 h-10 mb-2 opacity-80" style={{ color: spec.color }} />
        <span className="text-xs font-medium tracking-wide">{spec.name}</span>
      </div>
    );
  }

  return (
    <img
      src={SHIP_IMAGE_PATHS[classId]}
      alt={alt || spec.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
