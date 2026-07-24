/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { environment } from 'src/environments/environment'
import { Injectable, NgZone, inject } from '@angular/core'
import io from 'socket.io-client'
import { UserService } from './user.service'
type Socket = ReturnType<typeof io>

@Injectable({
  providedIn: 'root'
})
export class SocketIoService {
  private readonly ngZone = inject(NgZone)
  private readonly userService = inject(UserService)

  private _socket!: Socket

  constructor () {
    this.connect()
    this.userService.getLoggedInState().subscribe(() => {
      this.connect()
    })
  }

  connect () {
    this.ngZone.runOutsideAngular(() => {
      if (this._socket) {
        this._socket.disconnect()
      }
      const token = localStorage.getItem('token')
      const options: any = {
        path: (window.location.pathname.endsWith('/') ? window.location.pathname : window.location.pathname + '/') + 'socket.io'
      }
      if (token) {
        options.auth = { token }
      }
      if (environment.hostServer === '.') {
        this._socket = io(window.location.origin, options)
      } else {
        this._socket = io(environment.hostServer, options)
      }
    })
  }

  socket () {
    return this._socket
  }
}
