import { Router } from "express";
import {
  handleStripeCheckoutCancel,
  handleStripeCheckoutReturn,
  handleSslCommerzCancellation,
  handleSslCommerzFailure,
  handleSslCommerzIpn,
  handleSslCommerzSuccess,
} from "./payment.controller.js";

export const paymentRoute = Router();

paymentRoute.post("/sslcommerz/success", handleSslCommerzSuccess);
paymentRoute.post("/sslcommerz/fail", handleSslCommerzFailure);
paymentRoute.post("/sslcommerz/cancel", handleSslCommerzCancellation);
paymentRoute.post("/sslcommerz/ipn", handleSslCommerzIpn);
paymentRoute.get("/stripe/return", handleStripeCheckoutReturn);
paymentRoute.get("/stripe/cancel", handleStripeCheckoutCancel);
