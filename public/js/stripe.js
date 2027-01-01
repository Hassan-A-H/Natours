import axios from "axios";
import { showAlert } from "./alerts";

export const bookTour = async tourId => {
  try {
    const { data } = await axios.get(`/api/v1/bookings/checkout-session/${tourId}`);
    window.location.assign(data.session.url);
  } catch (err) {
    showAlert('error', err.response?.data?.message || 'Checkout is unavailable. Please try again.');
  }
};
