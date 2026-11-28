import logo from '../../../images/quicknotes-logo.svg'

export default function BrandLogo({ alt = '', className = '', ...props }) {
  return (
    <img
      src={logo}
      alt={alt}
      aria-hidden={alt ? undefined : 'true'}
      data-brand-logo=""
      className={`block shrink-0 object-contain ${className}`}
      draggable="false"
      {...props}
    />
  )
}
