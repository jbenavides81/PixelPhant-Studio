import { PATHS, type IconName } from './iconPaths';

export type { IconName };

/** A line icon in the current text colour. The logo switches to its small version below 32 px. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const shapes = name === 'logo' && size < 32 ? PATHS.logoSmall : PATHS[name];
  const logo = name === 'logo' || name === 'logoSmall';
  return (
    <svg
      className="pp-icon"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={logo ? (size < 32 ? 5 : 3.5) : 4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {shapes.map((s) => (
        <path key={s.d} d={s.d} fill={'fill' in s && s.fill ? 'currentColor' : undefined} stroke={'fill' in s && s.fill ? 'none' : undefined} />
      ))}
    </svg>
  );
}
