/** Font Awesome Free icons, served locally; license: /icons/LICENSE.txt. */
export default function Icon({ className = "" }: { className?: string }) {
  const name = className.split(/\s+/).find((part) =>
    part.startsWith("fa-") && !["fa-solid", "fa-brands", "fa-regular", "fa-spin"].includes(part)
  )?.slice(3);
  return (
    <svg className={`icon ${className}`} aria-hidden="true" focusable="false">
      <use href={`/icons/sprite.svg#${name}`} />
    </svg>
  );
}
