/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { Component, NgZone, type OnInit, inject } from '@angular/core'
import { Router, RouterLink } from '@angular/router'
import { ChallengeService } from '../Services/challenge.service'
import { UserService } from '../Services/user.service'
import { LoginGuard } from '../app.guard'
import { roles } from '../roles'
import { CommonModule } from '@angular/common'
import { MatCardModule } from '@angular/material/card'
import { MatButtonModule } from '@angular/material/button'
import { MatIconModule } from '@angular/material/icon'
import { MatProgressBarModule } from '@angular/material/progress-bar'
import { MatChipsModule } from '@angular/material/chips'
import { MatDividerModule } from '@angular/material/divider'
import { CookieService } from 'ngy-cookie'

@Component({
  selector: 'app-user-progress',
  templateUrl: './user-progress.component.html',
  styleUrls: ['./user-progress.component.scss'],
  imports: [
    CommonModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatChipsModule,
    MatDividerModule
  ]
})
export class UserProgressComponent implements OnInit {
  private readonly challengeService = inject(ChallengeService)
  private readonly userService = inject(UserService)
  private readonly loginGuard = inject(LoginGuard)
  private readonly router = inject(Router)
  private readonly cookieService = inject(CookieService)
  private readonly ngZone = inject(NgZone)

  public userEmail = ''
  public userRole = ''
  public totalChallenges = 0
  public solvedChallenges = 0
  public solvedPercent = 0
  public isLoading = true
  public isLoggedIn = false
  public challengesByDifficulty: { difficulty: number, total: number, solved: number }[] = []
  public roleLabel = ''
  public roleColor = ''

  ngOnInit (): void {
    this.isLoggedIn = !!localStorage.getItem('token')

    if (!this.isLoggedIn) {
      this.ngZone.run(async () => await this.router.navigate(['/login'], {
        queryParams: { redirectUrl: '/progress' }
      }))
      return
    }

    const payload = this.loginGuard.tokenDecode()
    if (payload?.data) {
      this.userEmail = payload.data.email || ''
      this.userRole = payload.data.role || ''
    }

    this.setRoleDisplay()
    this.loadProgress()
  }

  private setRoleDisplay (): void {
    switch (this.userRole) {
      case roles.admin:
        this.roleLabel = '🔑 Admin'
        this.roleColor = 'admin'
        break
      case 'student':
        this.roleLabel = '🎓 Student'
        this.roleColor = 'student'
        break
      case roles.accounting:
        this.roleLabel = '📊 Accounting'
        this.roleColor = 'accounting'
        break
      default:
        this.roleLabel = '🛒 Customer'
        this.roleColor = 'customer'
    }
  }

  private loadProgress (): void {
    this.isLoading = true
    this.challengeService.find({ sort: 'difficulty' }).subscribe({
      next: (challenges: any[]) => {
        this.totalChallenges = challenges.length
        this.solvedChallenges = challenges.filter(c => c.solved).length
        this.solvedPercent = this.totalChallenges > 0
          ? Math.round((this.solvedChallenges / this.totalChallenges) * 100)
          : 0

        const diffMap = new Map<number, { total: number, solved: number }>()
        for (const c of challenges) {
          const d = c.difficulty as number
          if (!diffMap.has(d)) diffMap.set(d, { total: 0, solved: 0 })
          const entry = diffMap.get(d)!
          entry.total++
          if (c.solved) entry.solved++
        }
        this.challengesByDifficulty = Array.from(diffMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([difficulty, counts]) => ({ difficulty, ...counts }))

        this.isLoading = false
      },
      error: () => { this.isLoading = false }
    })
  }

  goToScoreBoard (): void {
    this.ngZone.run(async () => await this.router.navigate(['/score-board']))
  }

  logout (): void {
    this.userService.saveLastLoginIp().subscribe({ next: () => {}, error: (err) => { console.log(err) } })
    localStorage.removeItem('token')
    this.cookieService.remove('token')
    sessionStorage.removeItem('bid')
    sessionStorage.removeItem('itemTotal')
    this.userService.isLoggedIn.next(false)
    this.ngZone.run(async () => await this.router.navigate(['/login']))
  }

  stars (count: number): number[] {
    return Array(count).fill(0)
  }
}
