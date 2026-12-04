import Header from '../components/Header'
import Footer from '../components/Footer'
import { PageSlot, SkipLink } from '../components/PageFrame'
import SuspendedNotice from '../components/SuspendedNotice'
import TStripe from '../components/TStripe'
import OfflineNotice from '../components/OfflineNotice'

// The frame around the main pages. <PageSlot /> is where the page that
// matches the address goes.
export default function AppLayout() {
  return (
    <>
      <SkipLink />
      <TStripe />
      <Header />
      <OfflineNotice />
      <SuspendedNotice />
      <PageSlot />
      <Footer />
    </>
  )
}
