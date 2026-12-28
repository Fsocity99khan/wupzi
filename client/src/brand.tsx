import { useId } from "react";

/** The Wupzi logo. "upzi" takes the surrounding text colour, so it works on light and dark pages. */
export function Wordmark({ className = "h-9" }: { className?: string }) {
  const id = useId();
  return (
    <svg className={`inline-block w-auto ${className}`} viewBox="116 116 980 460" role="img" aria-label="Wupzi">
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6366ff" />
        <stop offset="1" stopColor="#00d4a0" />
      </linearGradient>
      <path fill={`url(#${id})`} d="M266 116H426C525 116 576 180 576 266V425C576 517 520 575 426 575H266C172 575 116 517 116 425V266C116 180 172 116 266 116Z" />
      <path fill="#0d1220" d="M210 246H266L293 365L323 246H368L398 365L425 246H481L426 435H376L345 329L314 435H264Z" />
      <path fill="currentColor" fillRule="evenodd" d="M596 294H650V375C650 391 656 398 668 398C681 398 687 389 687 374V294H737V435H689V413C679 430 665 437 646 437C614 437 596 417 596 382ZM753 294H802V318C811 301 825 293 843 293C876 293 898 322 898 365C898 409 875 437 842 437C825 437 812 430 803 416V486H753ZM825 331C811 331 802 344 802 365C802 386 811 399 825 399C839 399 848 386 848 365C848 344 839 331 825 331ZM907 294H1030V325L964 398H1030V435H905V407L973 331H907ZM1045 294H1095V435H1045ZM1070 235C1084 235 1095 245 1095 258C1095 270 1084 280 1070 280C1056 280 1045 270 1045 258C1045 245 1056 235 1070 235Z" />
    </svg>
  );
}
