import { Controller, Get, Post, Body, Param, Query } from "@nestjs/common";
import { PublicService } from "./public.service";
import { SubmitOrderDto } from "./dto/submit-order.dto";
import { CreateBookingDto } from "./dto/create-booking.dto";

@Controller("public")
export class PublicController {
  constructor(private publicService: PublicService) {}

  @Get("tenant/:slug/menu")
  getMenu(@Param("slug") slug: string) {
    return this.publicService.getMenu(slug);
  }

  @Get("book/:slug")
  getBookingInfo(@Param("slug") slug: string) {
    return this.publicService.getBookingInfo(slug);
  }

  @Get("book/:slug/slots")
  getBookingSlots(
    @Param("slug") slug: string,
    @Query("date") date: string,
    @Query("guests") guests: string,
    @Query("outletId") outletId?: string
  ) {
    return this.publicService.getBookingSlots(slug, {
      date,
      guests: guests ? Number(guests) : 2,
      outletId,
    });
  }

  @Post("bookings")
  createBooking(@Body() body: CreateBookingDto) {
    return this.publicService.createBooking(body);
  }

  @Get("invoice/:id")
  getInvoice(@Param("id") id: string) {
    return this.publicService.getInvoice(id);
  }

  @Get("quote/:id")
  getQuote(@Param("id") id: string) {
    return this.publicService.getQuote(id);
  }

  @Get("receipt/:slug")
  getReceipt(@Param("slug") slug: string) {
    return this.publicService.getReceipt(slug);
  }

  @Post("orders")
  submitOrder(@Body() body: SubmitOrderDto) {
    return this.publicService.submitOrder(body);
  }

  @Post("delivery-orders")
  submitDeliveryOrder(@Body() body: any) {
    return this.publicService.submitDeliveryOrder(body);
  }
}
