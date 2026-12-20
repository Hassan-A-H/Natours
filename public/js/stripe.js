/* eslint-disable*/
import axios from "axios";
import { showAlert } from "./alerts";
// import Stripe from 'stripe';

// const stripe = Stripe(
//   'pk_test_51UhaE5FxOD8k9hqoXL3GqfU0ZAZie7pLsHthLhK6iViQU5ZzuVc3PyueYuG4b92ZkyJH8DaIhe11sJ8qtjin4e4E0045j02OT0'
// );

export const bookTour = async (tourId) => {
  try {
    // 1) Get checkout session from API
    const session = await axios(`/api/v1/bookings/checkout-session/${tourId}`);
    // console.log(session);

    //2) Create checkout form + chargecredit card
    if (session.data.status === "success") {
      window.location.href = session.data.session.url;
    }

    // await stripe.redirectToCheckout({
    //   sessionId: session.data.session.id
    // });
  } catch (err) {
    showAlert("error", err);
  }
};

// 2) Create checkout form + chargecredit card
// if (session.data.status === 'success') {
//   window.location.href = session.data.session.url;
// }
