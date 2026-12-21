import Image from 'next/image';

export function Brand() {
  return <a className="brand" href="/">
    <Image src="/brand/bcarz-horizontal-light.svg" alt="bCarz" width={768} height={244} unoptimized />
  </a>;
}
