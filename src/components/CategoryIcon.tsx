import {
  Cog,
  Droplets,
  Factory,
  HardHat,
  Home,
  Layers,
  LayoutGrid,
  Nut,
  Package,
  Paintbrush,
  Sprout,
  Trees,
  Wrench,
  Zap,
} from 'lucide-react';
import type { CategoryIconName } from '../data/catalog';

interface CategoryIconProps {
  name: CategoryIconName;
  className?: string;
}

export function CategoryIcon({ name, className = 'w-4 h-4' }: CategoryIconProps) {
  switch (name) {
    case 'Factory':
      return <Factory className={className} aria-hidden="true" />;
    case 'Package':
      return <Package className={className} aria-hidden="true" />;
    case 'Layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'Trees':
      return <Trees className={className} aria-hidden="true" />;
    case 'Cog':
      return <Cog className={className} aria-hidden="true" />;
    case 'Wrench':
      return <Wrench className={className} aria-hidden="true" />;
    case 'Nut':
      return <Nut className={className} aria-hidden="true" />;
    case 'Paintbrush':
      return <Paintbrush className={className} aria-hidden="true" />;
    case 'Droplets':
      return <Droplets className={className} aria-hidden="true" />;
    case 'Zap':
      return <Zap className={className} aria-hidden="true" />;
    case 'Sprout':
      return <Sprout className={className} aria-hidden="true" />;
    case 'Home':
      return <Home className={className} aria-hidden="true" />;
    case 'HardHat':
      return <HardHat className={className} aria-hidden="true" />;
    case 'LayoutGrid':
    default:
      return <LayoutGrid className={className} aria-hidden="true" />;
  }
}
