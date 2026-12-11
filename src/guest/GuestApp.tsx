import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import PropertyHomePage from './pages/PropertyHomePage'
import GuestStorePage from './pages/GuestStorePage'
import GuestCartPage from './pages/GuestCartPage'
import GuestCheckoutPage from './pages/GuestCheckoutPage'

/** Guest flow reached by scanning the QR code inside a property. No login. */
export default function GuestApp() {
  // Unknown sub-path → back to this property's home. Explicit path: under
  // React Router v7 a relative "." inside a "*" route keeps the unknown
  // segment and would redirect to itself.
  const { code = '' } = useParams()
  return (
    <Routes>
      <Route index element={<PropertyHomePage />} />
      <Route path="store/:storeId" element={<GuestStorePage />} />
      <Route path="cart" element={<GuestCartPage />} />
      <Route path="checkout" element={<GuestCheckoutPage />} />
      <Route path="*" element={<Navigate to={`/qr/${encodeURIComponent(code)}`} replace />} />
    </Routes>
  )
}
