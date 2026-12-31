export default function Artwork({
  url,
  index = 0,
  className,
}: {
  url?: string | null;
  index?: number;
  className?: string;
}) {
  const fallback = "./art" + (index % 3) + ".png";
  return (
    <img
      key={url || fallback}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      src={url || fallback}
      alt=""
      onError={(e) => {
        if (e.currentTarget.getAttribute("src") !== fallback)
          e.currentTarget.src = fallback;
      }}
    />
  );
}
