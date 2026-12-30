/** The Deals Engine mark: a percent sign built from two gears and a rod. The gears follow the surrounding text colour and the rod the theme's signal colour, so it reads on the header, on panels and in both themes. */
const GEARS =
  "M50.3 26.8 57.7 27.6 57.7 36.4 50.3 37.2 48.1 42.7 52.7 48.5 46.5 54.7 40.7 50.1 35.2 52.3 34.4 59.7 25.6 59.7 24.8 52.3 19.3 50.1 13.5 54.7 7.3 48.5 11.9 42.7 9.7 37.2 2.3 36.4 2.3 27.6 9.7 26.8 11.9 21.3 7.3 15.5 13.5 9.3 19.3 13.9 24.8 11.7 25.6 4.3 34.4 4.3 35.2 11.7 40.7 13.9 46.5 9.3 52.7 15.5 48.1 21.3ZM20 32a10 10 0 1 0 20 0a10 10 0 1 0 -20 0ZM110.8 91.0 117.2 94.5 113.9 102.6 106.8 100.6 102.6 104.8 104.6 111.9 96.5 115.2 93.0 108.8 87.0 108.8 83.5 115.2 75.4 111.9 77.4 104.8 73.2 100.6 66.1 102.6 62.8 94.5 69.2 91.0 69.2 85.0 62.8 81.5 66.1 73.4 73.2 75.4 77.4 71.2 75.4 64.1 83.5 60.8 87.0 67.2 93.0 67.2 96.5 60.8 104.6 64.1 102.6 71.2 106.8 75.4 113.9 73.4 117.2 81.5 110.8 85.0ZM80 88a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z";
const ROD = "M81 8H101L39 112H19Z";

export default function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <path d={GEARS} fill="currentColor" fillRule="evenodd" />
      <path d={ROD} style={{ fill: "var(--signal)" }} />
    </svg>
  );
}
